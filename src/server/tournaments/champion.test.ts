import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "./testHelpers";
import { getOverallStandings, recordGameResult } from "./groupMatchService";
import { getTournamentChampion } from "./champion";

async function playedTournament() {
  const club = await prisma.club.create({
    data: { name: "Champion Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (const [i, skillLevel] of [5, 4, 3, 2].entries()) {
    const user = await prisma.user.create({
      data: {
        email: `champ${i}-${Math.random()}@example.com`,
        name: `Player ${i}`,
        passwordHash: "hash",
      },
    });
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel,
        },
      }),
    );
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: memberships[0].userId,
    format: "SINGLES",
    memberIds: memberships.map((m) => m.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 2,
    bestOf3: false,
  });
  const adminId = memberships[0].userId;

  // Entrant A of every pairing wins, so the group order follows entrant order.
  for (const match of tournament.matches.filter((m) => m.stage === "GROUP")) {
    await recordGameResult({ matchId: match.id, userId: adminId, scoreA: 21, scoreB: 15 });
  }
  return { tournament, adminId };
}

async function playFinal(tournamentId: string, adminId: string) {
  const final = await prisma.match.findFirstOrThrow({
    where: { tournamentId, stage: "KNOCKOUT" },
  });
  await recordGameResult({ matchId: final.id, userId: adminId, scoreA: 21, scoreB: 10 });
  return final;
}

describe("getTournamentChampion", () => {
  it("is null while the tournament is still running", async () => {
    const { tournament } = await playedTournament();
    expect(await getTournamentChampion(tournament)).toBeNull();
  });

  it("names the Final's winner and their team name once the tournament is completed", async () => {
    const { tournament, adminId } = await playedTournament();
    const final = await playFinal(tournament.id, adminId);
    await prisma.entrant.update({ where: { id: final.entrantAId }, data: { name: "Net Ninjas" } });

    const done = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect(done.status).toBe("COMPLETED");

    const champion = await getTournamentChampion(done);
    expect(champion).toEqual({
      teamName: "Net Ninjas",
      playerNames: [expect.stringMatching(/^Player \d$/)],
    });
  });

  it("has no team name when the champion never set one", async () => {
    const { tournament, adminId } = await playedTournament();
    await playFinal(tournament.id, adminId);
    const done = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect((await getTournamentChampion(done))?.teamName).toBeNull();
  });
});

describe("getOverallStandings", () => {
  it("puts the champion first with their final counted in their record", async () => {
    const { tournament, adminId } = await playedTournament();
    const final = await playFinal(tournament.id, adminId);

    const rows = await getOverallStandings(tournament.id);

    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({ entrantId: final.entrantAId, rank: 1, placement: "Champion" });
    expect(rows[1]).toMatchObject({
      entrantId: final.entrantBId,
      rank: 2,
      placement: "Runner-up",
    });
    // Final adds a win (21 points for, 10 against) on top of the group record.
    const champion = rows[0];
    expect(champion.wins).toBeGreaterThanOrEqual(1);
    expect(champion.pointsWon).toBeGreaterThanOrEqual(21);
    expect(rows[2].placement).toBeNull();
  });
});
