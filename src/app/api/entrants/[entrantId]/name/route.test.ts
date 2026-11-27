import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { PATCH } from "./route";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Name Route Club", inviteCode: `CODE${Math.random()}` },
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
  const entrantOf = (i: number) =>
    tournament.entrants.find((e) =>
      e.members.some((m) => m.membershipId === people[i].membership.id),
    )!;
  const rename = (entrantId: string, name: unknown, token?: string) =>
    PATCH(
      jsonRequest(`http://localhost/api/entrants/${entrantId}/name`, {
        method: "PATCH",
        body: { name },
        token,
      }),
      { params: Promise.resolve({ entrantId }) },
    );
  return { people, entrantOf, rename };
}

describe("PATCH /api/entrants/:id/name", () => {
  it("names the team for its own member", async () => {
    const { people, entrantOf, rename } = await setup();

    const response = await rename(entrantOf(1).id, "Net Ninjas", people[1].token);

    expect(response.status).toBe(200);
    expect((await response.json()).entrant.name).toBe("Net Ninjas");
  });

  it("needs a session", async () => {
    const { entrantOf, rename } = await setup();
    expect((await rename(entrantOf(1).id, "X")).status).toBe(401);
  });

  it("refuses another team's member with a 403", async () => {
    const { people, entrantOf, rename } = await setup();
    expect((await rename(entrantOf(2).id, "Not mine", people[1].token)).status).toBe(403);
  });

  it("answers 409 for a name another team has", async () => {
    const { people, entrantOf, rename } = await setup();
    await rename(entrantOf(1).id, "Net Ninjas", people[1].token);

    expect((await rename(entrantOf(2).id, "net ninjas", people[2].token)).status).toBe(409);
  });

  it("answers 400 for a name that is too long or has hidden characters", async () => {
    const { people, entrantOf, rename } = await setup();
    expect((await rename(entrantOf(1).id, "x".repeat(31), people[1].token)).status).toBe(400);
    // Right-to-left override, built from its code point so the source holds no
    // invisible characters.
    const rightToLeftOverride = String.fromCodePoint(0x202e);
    expect((await rename(entrantOf(1).id, `a${rightToLeftOverride}b`, people[1].token)).status).toBe(400);
  });

  it("answers 400 for a body that isn't a string or null", async () => {
    const { people, entrantOf, rename } = await setup();
    expect((await rename(entrantOf(1).id, 42, people[1].token)).status).toBe(400);
    expect((await rename(entrantOf(1).id, "x".repeat(500), people[1].token)).status).toBe(400);
  });

  it("clears the name with null", async () => {
    const { people, entrantOf, rename } = await setup();
    await rename(entrantOf(1).id, "Net Ninjas", people[1].token);

    const response = await rename(entrantOf(1).id, null, people[1].token);

    expect((await response.json()).entrant.name).toBeNull();
  });
});
