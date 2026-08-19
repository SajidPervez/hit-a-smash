import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "./testHelpers";
import {
  awardPoint,
  getLiveMatch,
  ForbiddenError,
  NoOpponentError,
  AlreadyDecidedError,
  NotSingleEliminationMatchError,
} from "./liveScoreService";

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

describe("awardPoint", () => {
  // 21 sequential real-network awardPoint round-trips below — needs more
  // headroom than the default 30s test timeout.
  it("accumulates points and finalizes the match once a side reaches a valid final score", async () => {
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

    for (let i = 0; i < 21; i++) {
      await awardPoint({ matchId: match.id, userId: playerA.userId, side: "A" });
    }

    const live = await getLiveMatch(match.id);
    expect(live.scoreA).toBe(21);
    expect(live.scoreB).toBe(0);
    expect(live.locked).toBe(true);

    const updated = await prisma.match.findUniqueOrThrow({ where: { id: match.id } });
    expect(updated.winnerId).toBe(match.entrantAId);
    expect(updated.scoreA).toBe(21);
    expect(updated.scoreB).toBe(0);
  }, 120000);

  it("rejects a point from someone not in the match and not a club admin", async () => {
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
    const inMatchMembershipIds = [match.entrantAId, match.entrantBId].map(
      (eId) => tournament.entrants.find((e) => e.id === eId)!.members[0].membershipId,
    );
    const outsider = memberships.find(
      (m) => m.role !== "ADMIN" && !inMatchMembershipIds.includes(m.id),
    )!;

    await expect(
      awardPoint({ matchId: match.id, userId: outsider.userId, side: "A" }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("rejects awarding a point on a bye match", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 4, 3, 2, 1,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });
    const bye = tournament.matches.find((m) => m.entrantBId === null)!;
    const admin = memberships[0];

    await expect(
      awardPoint({ matchId: bye.id, userId: admin.userId, side: "A" }),
    ).rejects.toThrow(NoOpponentError);
  });

  // 21 sequential real-network awardPoint round-trips below — needs more
  // headroom than the default 30s test timeout.
  it("rejects awarding a point once the match is already decided", async () => {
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

    for (let i = 0; i < 21; i++) {
      await awardPoint({ matchId: match.id, userId: playerA.userId, side: "A" });
    }

    await expect(
      awardPoint({ matchId: match.id, userId: playerA.userId, side: "A" }),
    ).rejects.toThrow(AlreadyDecidedError);
  }, 120000);

  it("rejects awarding a point on a match belonging to a GROUP_KNOCKOUT tournament", async () => {
    const { club, memberships } = await createClubWithActiveMembers([
      5, 3, 4, 2,
    ]);
    const tournament = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    });

    await expect(
      awardPoint({
        matchId: tournament.matches[0].id,
        userId: memberships[0].userId,
        side: "A",
      }),
    ).rejects.toThrow(NotSingleEliminationMatchError);
  });
});
