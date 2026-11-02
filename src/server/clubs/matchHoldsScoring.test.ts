import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { addCourt, assignMatchCourt } from "@/server/clubs/courtService";
import { forfeitMatch, recordGameResult } from "@/server/tournaments/groupMatchService";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { HoldOverrideForbiddenError, MatchHeldError } from "./matchHolds";

/**
 * A 4-player group stage. Every player is in three matches, so two matches
 * sharing a player always exist: `first` and `second`.
 */
async function setup() {
  const club = await prisma.club.create({
    data: { name: "Hold Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (let i = 0; i < 4; i++) {
    const user = await prisma.user.create({
      data: { email: `m${i}-${Math.random()}@example.com`, name: `Player ${i}`, passwordHash: "x" },
    });
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel: 3,
        },
      }),
    );
  }
  const adminId = memberships[0].userId;
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    format: "SINGLES",
    requestedByUserId: adminId,
    memberIds: memberships.map((m) => m.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 4,
    bestOf3: true,
  });

  const first = tournament.matches[0];
  const second = tournament.matches.find(
    (m) =>
      m.id !== first.id &&
      [m.entrantAId, m.entrantBId].some((id) => id === first.entrantAId),
  )!;
  const members = async (matchId: string) => {
    const m = await prisma.match.findUniqueOrThrow({
      where: { id: matchId },
      include: {
        entrantA: { include: { members: { include: { membership: true } } } },
        entrantB: { include: { members: { include: { membership: true } } } },
      },
    });
    return [...m.entrantA.members, ...(m.entrantB?.members ?? [])].map((x) => x.membership);
  };
  const secondMembers = await members(second.id);
  const secondPlayer = secondMembers.find((m) => m.role === "MEMBER")!;
  const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
  return { club, adminId, first, second, secondPlayer, court };
}

const game = (matchId: string, userId: string, extra: object = {}) =>
  recordGameResult({ matchId, userId, scoreA: 21, scoreB: 10, ...extra });

describe("scoring a match while a player is busy in another", () => {
  it("is refused while the player's other match is on court now", async () => {
    const { adminId, first, second, secondPlayer, court } = await setup();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });

    await expect(game(second.id, secondPlayer.userId)).rejects.toBeInstanceOf(MatchHeldError);
    await expect(game(second.id, secondPlayer.userId)).rejects.toThrow(
      /other match \(Court 1\) hasn't been scored yet\. Score that match first\./,
    );
    expect(await prisma.game.count({ where: { matchId: second.id } })).toBe(0);
  });

  it("names the player without stray spaces from the stored name", async () => {
    const { adminId, first, second, secondPlayer, court } = await setup();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });
    // Every player is in two of these matches, so any name in the message will do:
    // give them all a trailing space and check none survives.
    await prisma.user.updateMany({ data: { name: "Misbah Sabir " } });

    await expect(game(second.id, secondPlayer.userId)).rejects.toThrow(
      /^Misbah Sabir's other match/,
    );
  });

  it("is refused while the player's other match has a score started, even off court", async () => {
    const { adminId, first, second, secondPlayer } = await setup();
    await game(first.id, adminId);

    await expect(game(second.id, secondPlayer.userId)).rejects.toThrow(
      /has a game recorded but isn't finished/,
    );
  });

  it("unlocks once the other match is decided", async () => {
    const { adminId, first, second, secondPlayer, court } = await setup();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });
    await game(first.id, adminId);
    await game(first.id, adminId); // 2-0: decided

    const recorded = await game(second.id, secondPlayer.userId);
    expect(recorded.game.matchId).toBe(second.id);
  });

  it("lets the held match carry on once it has started, so it can always be finished", async () => {
    const { adminId, first, second, secondPlayer } = await setup();
    // The second match got going first (no clash at the time) ...
    await game(second.id, secondPlayer.userId);
    // ... then the first one is put on court now: the second is underway, so it isn't held.
    const court = await prisma.court.findFirstOrThrow();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });

    const next = await game(second.id, secondPlayer.userId);
    expect(next.match.winnerId).not.toBeNull();
  });

  it("is not held when the player's other match is only queued, not on court now", async () => {
    const { adminId, first, court } = await setup();
    // A court queue runs in play order. `first` leads it, so it is on court now;
    // the other round-1 match shares no player with it, and a round-2 match
    // (which shares a player with that other match) queues behind `first`.
    const target = await prisma.match.findFirstOrThrow({
      where: { id: { not: first.id }, round: first.round, tournamentId: first.tournamentId },
    });
    const queued = await prisma.match.findFirstOrThrow({
      where: { round: 2, tournamentId: first.tournamentId },
    });
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });
    await assignMatchCourt({ matchId: queued.id, requestedByUserId: adminId, courtId: court.id });

    const recorded = await game(target.id, adminId);
    expect(recorded.game.matchId).toBe(target.id);
  });

  it("lets a club admin override, and no one else", async () => {
    const { adminId, first, second, secondPlayer, court } = await setup();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });

    await expect(
      game(second.id, secondPlayer.userId, { overrideHold: true }),
    ).rejects.toBeInstanceOf(HoldOverrideForbiddenError);
    const recorded = await game(second.id, adminId, { overrideHold: true });
    expect(recorded.game.matchId).toBe(second.id);
  });

  it("never holds a forfeit, which is how a held match can be moved along", async () => {
    const { adminId, first, second, court } = await setup();
    await assignMatchCourt({ matchId: first.id, requestedByUserId: adminId, courtId: court.id });

    const forfeited = await forfeitMatch({
      matchId: second.id,
      userId: adminId,
      forfeitingEntrantId: second.entrantAId,
    });
    expect(forfeited.winnerId).not.toBeNull();
  });
});
