import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { addCourt, assignMatchCourt, PlayerDoubleBookedError } from "./courtService";
import { getCourtSchedule } from "./courtSchedule";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

/**
 * A 4-player group stage: round 1 is {a,b} and {c,d}, round 2 {a,c} and {b,d},
 * round 3 {a,d} and {b,c} (in some order). The tournament has a session well
 * in the future, so every court is timed from that session's start.
 */
async function setup() {
  const club = await prisma.club.create({
    data: { name: "Clash Club", inviteCode: `CODE${Math.random()}` },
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
  const entrants = (m: { entrantAId: string; entrantBId: string | null }) =>
    new Set([m.entrantAId, m.entrantBId]);
  const [r1x, r1y] = round(1);
  // A round-2 and a round-3 match that share a player but not with r1x/r1y's order.
  const r2 = round(2);
  const r3 = round(3);
  const sharing = (list: typeof r2, other: (typeof r2)[number]) =>
    list.find((m) => [...entrants(m)].some((id) => entrants(other).has(id)))!;
  const r2x = r2[0];
  const r3shared = sharing(r3, r2x);
  return { club, adminId, court1, court2, r1x, r1y, r2x, r3shared, tournament };
}

const assign = (adminId: string, matchId: string, courtId: string) =>
  assignMatchCourt({ matchId, requestedByUserId: adminId, courtId });

describe("one player, one match at a time: queues that line up later", () => {
  it("refuses two matches sharing a player that would be second on their courts at once", async () => {
    const { adminId, court1, court2, r1x, r1y, r2x, r3shared } = await setup();
    // Both courts start with a match of their own, so r2x and r3shared are each
    // second in a queue: nobody is on court now with them, yet they overlap.
    await assign(adminId, r1x.id, court1.id);
    await assign(adminId, r1y.id, court2.id);
    await assign(adminId, r2x.id, court1.id);

    await expect(assign(adminId, r3shared.id, court2.id)).rejects.toBeInstanceOf(
      PlayerDoubleBookedError,
    );
    await expect(assign(adminId, r3shared.id, court2.id)).rejects.toThrow(
      /at the same time, so this match can't go on Court 2\./,
    );
    const stored = await prisma.match.findUniqueOrThrow({ where: { id: r3shared.id } });
    expect(stored.courtId).toBeNull();
  });

  it("allows each round's matches side by side, and a player's next match after their last", async () => {
    const { adminId, court1, court2, r1x, r1y, tournament } = await setup();
    // Same-round matches share no player, so they can run at once. Each round-2
    // match then follows a round-1 match its players were in.
    const [r2x, r2y] = tournament.matches.filter((m) => m.round === 2);
    await assign(adminId, r1x.id, court1.id);
    await assign(adminId, r1y.id, court2.id);
    const first = await assign(adminId, r2x.id, court1.id);
    const second = await assign(adminId, r2y.id, court2.id);
    expect([first.courtId, second.courtId]).toEqual([court1.id, court2.id]);
  });

  it("warns admins about a clash that is already there, even once both are overdue", async () => {
    const { club, adminId, court1, court2, r1x, r1y } = await setup();
    await assign(adminId, r1x.id, court1.id);
    await assign(adminId, r1y.id, court2.id);
    // Force the same player into both, as assignments made before the check could.
    await prisma.match.update({ where: { id: r1y.id }, data: { entrantAId: r1x.entrantAId } });

    // 19:00: both matches' 18:00 to 18:20 slots are long over, so both are overdue.
    const during = await getCourtSchedule(club.id, undefined, Date.parse("2035-01-05T19:00:00Z"));
    const clash = during.warnings.find((w) => w.kind === "double-booked");
    expect(clash?.message).toMatch(
      /is booked in two matches at the same time \(Court 1 and Court 2\)/,
    );
    expect(during.warnings.filter((w) => w.kind === "double-booked")).toHaveLength(1);
  });
});
