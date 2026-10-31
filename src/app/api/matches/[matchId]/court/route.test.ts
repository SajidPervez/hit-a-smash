import { describe, expect, it } from "vitest";
import { TournamentFormat } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { addCourt } from "@/server/clubs/courtService";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { PATCH } from "./route";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Court Route Club", inviteCode: `CODE${Math.random()}` },
  });
  const people = [];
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
    format: TournamentFormat.SINGLES,
    memberIds: people.map((p) => p.membership.id),
  });
  const court = await addCourt({ clubId: club.id, requestedByUserId: people[0].user.id });
  const assign = (matchId: string, courtId: string | null, token?: string) =>
    PATCH(
      jsonRequest(`http://localhost/api/matches/${matchId}/court`, {
        method: "PATCH",
        body: { courtId },
        token,
      }),
      { params: Promise.resolve({ matchId }) },
    );
  return { people, tournament, court, assign, club };
}

describe("PATCH /api/matches/:id/court", () => {
  it("lets two matches queue on the same court", async () => {
    const { people, tournament, court, assign } = await setup();
    const [m1, m2] = tournament.matches;

    expect((await assign(m1.id, court.id, people[0].token)).status).toBe(200);
    const second = await assign(m2.id, court.id, people[0].token);

    expect(second.status).toBe(200);
    expect((await second.json()).match.courtId).toBe(court.id);
  });

  it("returns no warnings for an ordinary assignment", async () => {
    const { people, tournament, court, assign } = await setup();

    const response = await assign(tournament.matches[0].id, court.id, people[0].token);

    expect((await response.json()).warnings).toEqual([]);
  });

  async function setupSharedPlayer() {
    const ctx = await setup();
    const courtB = await addCourt({ clubId: ctx.club.id, requestedByUserId: ctx.people[0].user.id });
    const [m1, m2] = ctx.tournament.matches;
    // Force the same entrant into both round-1 matches.
    await prisma.match.update({ where: { id: m2.id }, data: { entrantAId: m1.entrantAId } });
    return { ...ctx, courtA: ctx.court, courtB, m1, m2 };
  }

  it("refuses, with the reason, to put a player on court twice at once", async () => {
    const { people, courtA, courtB, m1, m2, assign } = await setupSharedPlayer();

    expect((await assign(m1.id, courtA.id, people[0].token)).status).toBe(200);
    const response = await assign(m2.id, courtB.id, people[0].token);

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/already booked on Court 1 at the same time/);
    const stored = await prisma.match.findUniqueOrThrow({ where: { id: m2.id } });
    expect(stored.courtId).toBeNull();
  });

  it("still lets that player's second match queue behind their first", async () => {
    const { people, courtA, m1, m2, assign } = await setupSharedPlayer();

    await assign(m1.id, courtA.id, people[0].token);
    const response = await assign(m2.id, courtA.id, people[0].token);

    expect(response.status).toBe(200);
    expect((await response.json()).match.courtId).toBe(courtA.id);
  });

  it("is still admin-only", async () => {
    const { people, tournament, court, assign } = await setup();

    expect((await assign(tournament.matches[0].id, court.id, people[1].token)).status).toBe(403);
    expect((await assign(tournament.matches[0].id, court.id)).status).toBe(401);
  });
});
