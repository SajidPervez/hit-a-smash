import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { PATCH } from "./route";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Title Route Club", inviteCode: `CODE${Math.random()}` },
  });
  type Person = Awaited<ReturnType<typeof signUpAndLogin>> & {
    membership: { id: string };
  };
  const people: Person[] = [];
  for (let i = 0; i < 4; i++) {
    const { user, token } = await signUpAndLogin({ name: `Player ${i}` });
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
      },
    });
    people.push({ user, token, membership });
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: people[0].user.id,
    format: "SINGLES",
    memberIds: people.map((p) => p.membership.id),
  });
  const rename = (title: unknown, token?: string, id = tournament.id) =>
    PATCH(
      jsonRequest(`http://localhost/api/tournaments/${id}/title`, {
        method: "PATCH",
        body: { title },
        token,
      }),
      { params: Promise.resolve({ tournamentId: id }) },
    );
  return { people, tournament, rename };
}

describe("PATCH /api/tournaments/:id/title", () => {
  it("renames a live tournament for a club admin", async () => {
    const { people, rename } = await setup();

    const response = await rename("Wednesday Finals", people[0].token);

    expect(response.status).toBe(200);
    expect((await response.json()).tournament.title).toBe("Wednesday Finals");
  });

  it("needs a session", async () => {
    const { rename } = await setup();
    expect((await rename("X")).status).toBe(401);
  });

  it("refuses regular members with a 403", async () => {
    const { people, rename } = await setup();
    expect((await rename("Nope", people[1].token)).status).toBe(403);
  });

  it("answers 400 for an empty, over-long or non-string title", async () => {
    const { people, rename } = await setup();
    expect((await rename("   ", people[0].token)).status).toBe(400);
    expect((await rename("x".repeat(101), people[0].token)).status).toBe(400);
    expect((await rename(42, people[0].token)).status).toBe(400);
  });

  it("404s an unknown tournament", async () => {
    const { people, rename } = await setup();
    expect((await rename("X", people[0].token, "nope")).status).toBe(404);
  });
});
