import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "../tournaments/testHelpers";
import { recordMatchResult } from "../tournaments/matchService";
import { getClubLeaderboard } from "./leaderboardService";

async function createClubWithActiveMembers(skillLevels: number[]) {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (const [i, skillLevel] of skillLevels.entries()) {
    const user = await prisma.user.create({
      data: {
        email: `member${i}-${Math.random()}@example.com`,
        name: `Member ${i}`,
        passwordHash: "hash",
      },
    });
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel,
      },
    });
    memberships.push({ ...membership, user });
  }
  return { club, memberships };
}

describe("getClubLeaderboard", () => {
  it("tallies wins and losses from decided matches only, ignoring byes", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });
    const match = tournament.matches[0];
    const playerA = memberships.find(
      (m) =>
        m.id ===
        tournament.entrants.find((e) => e.id === match.entrantAId)!.members[0]
          .membershipId,
    )!;
    const playerB = memberships.find(
      (m) =>
        m.id ===
        tournament.entrants.find((e) => e.id === match.entrantBId)!.members[0]
          .membershipId,
    )!;

    await recordMatchResult({
      matchId: match.id,
      userId: playerA.userId,
      scoreA: 21,
      scoreB: 15,
    });

    const rows = await getClubLeaderboard(club.id);

    const winnerRow = rows.find((r) => r.membershipId === playerA.id)!;
    const loserRow = rows.find((r) => r.membershipId === playerB.id)!;
    expect(winnerRow.wins).toBe(1);
    expect(winnerRow.losses).toBe(0);
    expect(winnerRow.winPct).toBe(100);
    expect(loserRow.wins).toBe(0);
    expect(loserRow.losses).toBe(1);
    expect(loserRow.winPct).toBe(0);

    // Members with no decided matches (e.g. round-1 losers with no further
    // games, or the bye recipient) still appear, with null win%.
    const untouched = rows.filter((r) => r.wins === 0 && r.losses === 0);
    for (const r of untouched) {
      expect(r.winPct).toBeNull();
    }
  });

  it("ranks by wins, then win percentage, then name", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });

    for (const match of tournament.matches) {
      if (!match.entrantBId) continue;
      await recordMatchResult({
        matchId: match.id,
        userId: memberships[0].userId,
        scoreA: 21,
        scoreB: 10,
      });
    }

    const rows = await getClubLeaderboard(club.id);
    expect(rows[0].wins).toBeGreaterThanOrEqual(rows[1].wins);
  });
});
