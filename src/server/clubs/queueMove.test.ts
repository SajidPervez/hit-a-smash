import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  addCourt,
  assignMatchCourt,
  moveMatchInQueue,
  ForbiddenError,
  MatchAlreadyDecidedError,
  MatchNotOnCourtError,
  MoveDoubleBookedError,
  type QueueMove,
} from "./courtService";
import { getCourtSchedule } from "./courtSchedule";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

/**
 * A 4-player group stage (round 1 {a,b} {c,d}, round 2 {a,c} {b,d}, round 3
 * {a,d} {b,c}, in some order), with a session well in the future so courts are
 * timed from its start.
 */
async function setup() {
  const club = await prisma.club.create({
    data: { name: "Queue Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (let i = 0; i < 4; i++) {
    const user = await prisma.user.create({
      data: { email: `q${i}-${Math.random()}@example.com`, name: `Player ${i}`, passwordHash: "x" },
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
    bestOf3: false,
  });
  await prisma.tournament.update({
    where: { id: tournament.id },
    data: {
      matchMinutes: 20,
      timeZone: "UTC",
      sessions: { create: [{ date: "2035-01-05", startTime: "18:00", endTime: "21:00" }] },
    },
  });
  const court1 = await addCourt({ clubId: club.id, requestedByUserId: adminId });
  const court2 = await addCourt({ clubId: club.id, requestedByUserId: adminId });
  const round = (r: number) => tournament.matches.filter((m) => m.round === r);
  return { club, memberships, adminId, tournament, court1, court2, round };
}

const assign = (adminId: string, matchId: string, courtId: string) =>
  assignMatchCourt({ matchId, requestedByUserId: adminId, courtId });
const move = (adminId: string, matchId: string, how: QueueMove) =>
  moveMatchInQueue({ matchId, requestedByUserId: adminId, move: how });
const queueOf = async (clubId: string, courtId: string) =>
  (await getCourtSchedule(clubId)).queues
    .find((queue) => queue.courtId === courtId)!
    .entries.map((entry) => entry.matchId);

/** Three matches queued on one court, in round order: [first, second, third]. */
async function threeOnCourt1() {
  const ctx = await setup();
  const [first] = ctx.round(1);
  const [second] = ctx.round(2);
  const [third] = ctx.round(3);
  for (const match of [first, second, third]) await assign(ctx.adminId, match.id, ctx.court1.id);
  return { ...ctx, first, second, third };
}

describe("moveMatchInQueue", () => {
  it("starts in round order, then moves a match one place up", async () => {
    const { club, adminId, court1, first, second, third } = await threeOnCourt1();
    expect(await queueOf(club.id, court1.id)).toEqual([first.id, second.id, third.id]);

    await move(adminId, third.id, "up");

    expect(await queueOf(club.id, court1.id)).toEqual([first.id, third.id, second.id]);
  });

  it("moves a match one place down", async () => {
    const { club, adminId, court1, first, second, third } = await threeOnCourt1();

    await move(adminId, first.id, "down");

    expect(await queueOf(club.id, court1.id)).toEqual([second.id, first.id, third.id]);
  });

  it("brings a match to next, right behind the one on court now", async () => {
    const { club, adminId, court1, first, second, third } = await threeOnCourt1();

    await move(adminId, third.id, "next");

    const queue = (await getCourtSchedule(club.id)).queues.find((q) => q.courtId === court1.id)!;
    expect(queue.entries.map((e) => [e.matchId, e.position])).toEqual([
      [first.id, 0],
      [third.id, 1],
      [second.id, 2],
    ]);
  });

  it("lets a match move ahead of the one on court now", async () => {
    const { club, adminId, court1, first, second, third } = await threeOnCourt1();

    await move(adminId, second.id, "up");

    const queue = (await getCourtSchedule(club.id)).queues.find((q) => q.courtId === court1.id)!;
    expect(queue.entries.map((e) => [e.matchId, e.position])).toEqual([
      [second.id, 0],
      [first.id, 1],
      [third.id, 2],
    ]);
  });

  it("keeps a moved order when more matches are queued afterwards", async () => {
    const { club, adminId, court1, first, second, third, round } = await threeOnCourt1();
    await move(adminId, third.id, "up");
    const [late] = round(2).filter((m) => m.id !== second.id);

    await assign(adminId, late.id, court1.id);

    expect(await queueOf(club.id, court1.id)).toEqual([first.id, third.id, second.id, late.id]);
  });

  it("does nothing, without an error, at the ends of the queue or when already next", async () => {
    const { club, adminId, court1, first, second, third } = await threeOnCourt1();

    await move(adminId, first.id, "up");
    await move(adminId, third.id, "down");
    await move(adminId, second.id, "next");

    expect(await queueOf(club.id, court1.id)).toEqual([first.id, second.id, third.id]);
    expect(await prisma.match.count({ where: { id: first.id, playRank: { not: null } } })).toBe(0);
  });

  describe("who can, and what", () => {
    it("is for club admins only", async () => {
      const { memberships, third } = await threeOnCourt1();
      await expect(move(memberships[1].userId, third.id, "up")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
    });

    it("needs the match to be on a court", async () => {
      const { adminId, round } = await setup();
      await expect(move(adminId, round(1)[0].id, "up")).rejects.toBeInstanceOf(
        MatchNotOnCourtError,
      );
    });

    it("refuses a match that is already decided", async () => {
      const { adminId, third } = await threeOnCourt1();
      await prisma.match.update({
        where: { id: third.id },
        data: { winnerId: third.entrantAId },
      });
      await expect(move(adminId, third.id, "up")).rejects.toBeInstanceOf(
        MatchAlreadyDecidedError,
      );
    });
  });

  it("refuses a move that would put a player in two matches at the same time, and changes nothing", async () => {
    const { club, adminId, court1, court2, round } = await setup();
    const [r1x, r1y] = round(1);
    const [r2x, r2y] = round(2);
    // r3 matches each share a player with r2x and with r2y.
    const r3 = round(3)[0];
    // Court 1: r1x, r2x. Court 2: r1y, r2y, r3. r3 is third on court 2, after
    // r2x ends on court 1, so it is allowed to sit there.
    await assign(adminId, r1x.id, court1.id);
    await assign(adminId, r2x.id, court1.id);
    await assign(adminId, r1y.id, court2.id);
    await assign(adminId, r2y.id, court2.id);
    await assign(adminId, r3.id, court2.id);

    // Moving r3 up puts it second on court 2, level with r2x on court 1.
    await expect(move(adminId, r3.id, "up")).rejects.toBeInstanceOf(MoveDoubleBookedError);

    expect(await queueOf(club.id, court2.id)).toEqual([r1y.id, r2y.id, r3.id]);
    expect(await prisma.match.count({ where: { playRank: { not: null } } })).toBe(0);
  });
});
