import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import {
  buildMagicLinkUrl,
  consumeMagicLinkToken,
  createMagicLinkToken,
  findOrCreateMagicUser,
  MagicLinkExpiredError,
  MagicLinkInvalidError,
  nameFromEmail,
} from "./magicLinkService";

beforeEach(async () => {
  await prisma.magicLinkToken.deleteMany();
  await prisma.user.deleteMany();
});

afterEach(async () => {
  await prisma.magicLinkToken.deleteMany();
  await prisma.user.deleteMany();
});

describe("createMagicLinkToken", () => {
  it("stores only the hash of the token, never the token itself", async () => {
    const { token } = await createMagicLinkToken("Ana@Example.com ");

    const stored = await prisma.magicLinkToken.findFirst();
    expect(stored).not.toBeNull();
    expect(stored!.tokenHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(JSON.stringify(stored)).not.toContain(token);
    // Email is normalized for lookups.
    expect(stored!.email).toBe("ana@example.com");
  });

  it("keeps exactly one live token per email", async () => {
    const first = await createMagicLinkToken("ana@example.com");
    const second = await createMagicLinkToken("ana@example.com");

    expect(first.token).not.toBe(second.token);
    const rows = await prisma.magicLinkToken.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(
      createHash("sha256").update(second.token).digest("hex"),
    );
  });
});

describe("consumeMagicLinkToken", () => {
  it("returns the email for a valid token and marks it used", async () => {
    const { token } = await createMagicLinkToken("ana@example.com");

    await expect(consumeMagicLinkToken(token)).resolves.toBe(
      "ana@example.com",
    );

    const stored = await prisma.magicLinkToken.findFirst();
    expect(stored!.usedAt).not.toBeNull();
  });

  it("refuses a token that was already consumed", async () => {
    const { token } = await createMagicLinkToken("ana@example.com");
    await consumeMagicLinkToken(token);

    await expect(consumeMagicLinkToken(token)).rejects.toThrow(
      MagicLinkInvalidError,
    );
  });

  it("refuses an unknown token", async () => {
    await expect(consumeMagicLinkToken("nope")).rejects.toThrow(
      MagicLinkInvalidError,
    );
  });

  it("refuses an expired token", async () => {
    const { token } = await createMagicLinkToken("ana@example.com");
    await prisma.magicLinkToken.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await expect(consumeMagicLinkToken(token)).rejects.toThrow(
      MagicLinkExpiredError,
    );
  });

  it("a concurrent second claim loses the race", async () => {
    const { token } = await createMagicLinkToken("ana@example.com");
    const [first, second] = await Promise.allSettled([
      consumeMagicLinkToken(token),
      consumeMagicLinkToken(token),
    ]);
    const fulfilled = [first, second].filter((r) => r.status === "fulfilled");
    const rejected = [first, second].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });
});

describe("findOrCreateMagicUser", () => {
  it("creates a passwordless account with a name derived from the email", async () => {
    const user = await findOrCreateMagicUser("ana.maria@example.com");

    expect(user.email).toBe("ana.maria@example.com");
    expect(user.name).toBe("Ana Maria");

    const stored = await prisma.user.findUnique({ where: { id: user.id } });
    expect(stored!.passwordHash).toBeNull();
  });

  it("returns the existing account when the email is already registered", async () => {
    const created = await findOrCreateMagicUser("ana@example.com");
    await prisma.user.update({
      where: { id: created.id },
      data: { name: "Ana Custom", passwordHash: "preset-hash" },
    });

    const second = await findOrCreateMagicUser("ANA@example.com");
    expect(second.id).toBe(created.id);
    expect(second.name).toBe("Ana Custom");
  });
});

describe("nameFromEmail", () => {
  it("splits separators and title-cases", () => {
    expect(nameFromEmail("ana.maria@example.com")).toBe("Ana Maria");
    expect(nameFromEmail("jo_silva+tag@example.com")).toBe("Jo Silva Tag");
    expect(nameFromEmail("weird@example.com")).toBe("Weird");
  });

  it("falls back to Player when the local part is empty", () => {
    expect(nameFromEmail("@example.com")).toBe("Player");
  });
});

describe("buildMagicLinkUrl", () => {
  it("builds an absolute verify URL and keeps a safe next path", () => {
    expect(
      buildMagicLinkUrl("https://app.example", "tok", "/clubs/join"),
    ).toBe("https://app.example/api/auth/magic-link/verify?token=tok&next=%2Fclubs%2Fjoin");
  });

  it("omits the next param for the default path", () => {
    expect(buildMagicLinkUrl("https://app.example", "tok", "/")).toBe(
      "https://app.example/api/auth/magic-link/verify?token=tok",
    );
  });
});
