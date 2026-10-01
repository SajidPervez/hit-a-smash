import { beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";
import { createMagicLinkToken } from "@/server/auth/magicLinkService";

function request(url: string) {
  return new Request(url);
}

async function storedTokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

beforeEach(async () => {
  await prisma.magicLinkToken.deleteMany();
  await prisma.user.deleteMany();
});

describe("GET /api/auth/magic-link/verify", () => {
  it("signs in an existing email: consumes the token and sets the session cookie", async () => {
    await prisma.user.create({
      data: { email: "known@example.com", name: "Known" },
    });
    const { token } = await createMagicLinkToken("known@example.com");

    const response = await GET(
      request(
        `http://localhost:3000/api/auth/magic-link/verify?token=${token}`,
      ),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost:3000/");
    const cookie = response.cookies.get("session");
    expect(cookie?.value).toBeTruthy();

    const stored = await prisma.magicLinkToken.findFirst();
    expect(stored!.usedAt).not.toBeNull();
  });

  it("creates the account on first use (sign-up)", async () => {
    const { token } = await createMagicLinkToken("brand.new@example.com");

    const response = await GET(
      request(
        `http://localhost:3000/api/auth/magic-link/verify?token=${token}`,
      ),
    );

    expect(response.status).toBe(307);
    const user = await prisma.user.findUnique({
      where: { email: "brand.new@example.com" },
    });
    expect(user).not.toBeNull();
    expect(user!.name).toBe("Brand New");
    expect(user!.passwordHash).toBeNull();
  });

  it("follows a safe next path and rejects an external one", async () => {
    const safe = await createMagicLinkToken("next1@example.com");
    const safeResponse = await GET(
      request(
        `http://localhost:3000/api/auth/magic-link/verify?token=${safe.token}&next=%2Fclubs%2Fjoin`,
      ),
    );
    expect(safeResponse.headers.get("location")).toBe(
      "http://localhost:3000/clubs/join",
    );

    const evil = await createMagicLinkToken("next2@example.com");
    const evilResponse = await GET(
      request(
        `http://localhost:3000/api/auth/magic-link/verify?token=${evil.token}&next=${encodeURIComponent("https://evil.example")}`,
      ),
    );
    expect(evilResponse.headers.get("location")).toBe(
      "http://localhost:3000/",
    );
  });

  it("redirects back to the login form with an error for an unknown token", async () => {
    const response = await GET(
      request(
        `http://localhost:3000/api/auth/magic-link/verify?token=${"a".repeat(64)}`,
      ),
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain(
      "/login?error=magic_link&message=",
    );
    expect(response.headers.get("location")).toContain("already%20been%20used");
  });

  it("redirects with an expired message for a stale token", async () => {
    const { token } = await createMagicLinkToken("stale@example.com");
    await prisma.magicLinkToken.update({
      where: { tokenHash: await storedTokenHash(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const response = await GET(
      request(
        `http://localhost:3000/api/auth/magic-link/verify?token=${token}`,
      ),
    );

    expect(response.headers.get("location")).toContain("expired");
  });

  it("refuses a second use of the same link", async () => {
    const { token } = await createMagicLinkToken("reuse@example.com");
    await GET(
      request(`http://localhost:3000/api/auth/magic-link/verify?token=${token}`),
    );

    const second = await GET(
      request(`http://localhost:3000/api/auth/magic-link/verify?token=${token}`),
    );
    expect(second.headers.get("location")).toContain("already%20been%20used");
  });

  it("redirects to the login form when the token query param is missing", async () => {
    const response = await GET(
      request("http://localhost:3000/api/auth/magic-link/verify"),
    );

    expect(response.headers.get("location")).toContain("error=magic_link");
  });
});
