import { describe, expect, it } from "vitest";
import { TournamentFormat } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { addCourt, assignMatchCourt } from "./courtService";
import {
  describeSides,
  findTimeClashes,
  findCourtWarnings,
  findMyMatches,
  getCourtSchedule,
  queuePositionLabel,
  type CourtQueue,
} from "./courtSchedule";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

const player = (id: string) => ({ membershipId: id, name: id.toUpperCase() });
const entry = (
  matchId: string,
  position: number,
  a: string[],
  b: string[],
) => ({
  matchId,
  tournamentId: "t1",
  tournamentTitle: "T",
  round: 1,
  stage: null,
  position,
  sideA: a.map(player),
  sideB: b.map(player),
});
const queue = (label: string, entries: ReturnType<typeof entry>[]): CourtQueue => ({
  courtId: label,
  label,
  entries,
});

describe("findCourtWarnings", () => {
  it("is quiet when nobody is double-booked or playing straight after", () => {
    const queues = [
      queue("Court 1", [entry("m1", 0, ["a"], ["b"]), entry("m3", 1, ["e"], ["f"])]),
      queue("Court 2", [entry("m2", 0, ["c"], ["d"]), entry("m4", 1, ["g"], ["h"])]),
    ];
    expect(findCourtWarnings(queues)).toEqual([]);
  });

  it("warns when a player is on court now on two courts", () => {
    const queues = [
      queue("Court 1", [entry("m1", 0, ["a"], ["b"])]),
      queue("Court 2", [entry("m2", 0, ["a"], ["c"])]),
    ];
    const warnings = findCourtWarnings(queues);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].kind).toBe("double-booked");
    expect(warnings[0].message).toContain("A is on court now");
    expect(warnings[0].message).toContain("Court 1 and Court 2");
    expect(warnings[0].matchIds.sort()).toEqual(["m1", "m2"]);
  });

  it("warns when a player is on now and next up, with no rest", () => {
    const queues = [
      queue("Court 1", [entry("m1", 0, ["a"], ["b"])]),
      queue("Court 2", [entry("m2", 0, ["c"], ["d"]), entry("m3", 1, ["a"], ["e"])]),
    ];
    const warnings = findCourtWarnings(queues);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].kind).toBe("back-to-back");
    expect(warnings[0].message).toContain("A plays on Court 1 now and is next on Court 2");
  });

  it("also catches back-to-back matches on the same court", () => {
    const queues = [
      queue("Court 1", [entry("m1", 0, ["a"], ["b"]), entry("m2", 1, ["a"], ["c"])]),
    ];
    expect(findCourtWarnings(queues).map((w) => w.kind)).toEqual(["back-to-back"]);
  });

  it("ignores matches further down the queue", () => {
    const queues = [
      queue("Court 1", [
        entry("m1", 0, ["a"], ["b"]),
        entry("m2", 1, ["c"], ["d"]),
        entry("m3", 2, ["a"], ["e"]),
      ]),
    ];
    expect(findCourtWarnings(queues)).toEqual([]);
  });
});

describe("findMyMatches", () => {
  const queues = [
    queue("Court 1", [
      entry("m1", 0, ["a"], ["b"]),
      entry("m2", 1, ["c"], ["d"]),
      entry("m3", 5, ["a"], ["e"]),
    ]),
    queue("Court 2", [entry("m4", 0, ["f"], ["g"]), entry("m5", 2, ["h"], ["a"])]),
  ];

  it("lists every match the member plays in, soonest first, however deep in the queue", () => {
    const mine = findMyMatches(queues, "a");
    expect(mine.map((m) => [m.court, m.entry.matchId])).toEqual([
      ["Court 1", "m1"],
      ["Court 2", "m5"],
      ["Court 1", "m3"],
    ]);
  });

  it("is empty for a member with no matches or no membership", () => {
    expect(findMyMatches(queues, "zz")).toEqual([]);
    expect(findMyMatches(queues, null)).toEqual([]);
  });
});

describe("describeSides", () => {
  it("shows players only, or the team name with its players in brackets", () => {
    const plain = entry("m1", 0, ["a", "b"], ["c"]);
    expect(describeSides(plain)).toBe("A & B vs C");
    expect(describeSides({ ...plain, teamA: "Net Ninjas", teamB: null })).toBe(
      "Net Ninjas (A & B) vs C",
    );
  });
});

describe("queuePositionLabel", () => {
  it("names the first three places", () => {
    expect(queuePositionLabel(0)).toBe("now");
    expect(queuePositionLabel(1)).toBe("next");
    expect(queuePositionLabel(2)).toBe("#3 in line");
  });
});

/** A club with an admin and three members, and a finalized singles tournament. */
async function setup() {
  const club = await prisma.club.create({
    data: { name: "Queue Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships: { id: string }[] = [];
  let adminId = "";
  for (let i = 0; i < 4; i++) {
    const user = await signUp({
      email: `q${i}-${Math.random()}@example.com`,
      password: "password123",
      name: `Player ${i}`,
    });
    if (i === 0) adminId = user.id;
    memberships.push(
      await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel: 3,
          selfSkillLevel: 3,
        },
      }),
    );
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: adminId,
    format: TournamentFormat.SINGLES,
    memberIds: memberships.map((m) => m.id),
  });
  return { club, adminId, tournament };
}

describe("getCourtSchedule: stray spaces in stored names", () => {
  it("trims player names, so labels have no space before an apostrophe or ampersand", async () => {
    const { club, adminId, tournament } = await setup();
    const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
    const [m1] = tournament.matches;
    await assignMatchCourt({ matchId: m1.id, requestedByUserId: adminId, courtId: court.id });
    const entrant = await prisma.entrantMember.findFirstOrThrow({
      where: { entrantId: m1.entrantAId },
      include: { membership: true },
    });
    await prisma.user.update({
      where: { id: entrant.membership.userId },
      data: { name: "Misbah Sabir " },
    });

    const { queues } = await getCourtSchedule(club.id);
    const names = queues[0].entries[0].sideA.map((p) => p.name);
    expect(names).toEqual(["Misbah Sabir"]);
    expect(describeSides(queues[0].entries[0])).toMatch(/^Misbah Sabir vs /);
  });
});

describe("getCourtSchedule", () => {
  it("queues matches on a court in play order and moves along as matches finish", async () => {
    const { club, adminId, tournament } = await setup();
    const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
    const [m1, m2] = tournament.matches; // both round 1
    const final = tournament.matches.find((m) => m.round === 2);

    // Assign out of order: the queue still follows play order (round, then id).
    await assignMatchCourt({ matchId: m2.id, requestedByUserId: adminId, courtId: court.id });
    await assignMatchCourt({ matchId: m1.id, requestedByUserId: adminId, courtId: court.id });

    let schedule = await getCourtSchedule(club.id);
    expect(schedule.queues).toHaveLength(1);
    expect(schedule.queues[0].entries.map((e) => e.matchId)).toEqual([m1.id, m2.id]);
    expect(schedule.queues[0].entries.map((e) => e.position)).toEqual([0, 1]);
    expect(final).toBeUndefined(); // round 2 doesn't exist until round 1 is decided

    // Deciding the first match advances the queue by itself.
    await prisma.match.update({ where: { id: m1.id }, data: { winnerId: m1.entrantAId } });
    schedule = await getCourtSchedule(club.id);
    expect(schedule.queues[0].entries.map((e) => [e.matchId, e.position])).toEqual([[m2.id, 0]]);
  });

  it("names the players on each side", async () => {
    const { club, adminId, tournament } = await setup();
    const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
    await assignMatchCourt({
      matchId: tournament.matches[0].id,
      requestedByUserId: adminId,
      courtId: court.id,
    });

    const [only] = (await getCourtSchedule(club.id)).queues[0].entries;
    expect(only.sideA).toHaveLength(1);
    expect(only.sideB).toHaveLength(1);
    expect(only.sideA[0].name).toMatch(/^Player \d$/);
  });

  it("ignores a cancelled tournament's assignments", async () => {
    const { club, adminId, tournament } = await setup();
    const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
    await assignMatchCourt({
      matchId: tournament.matches[0].id,
      requestedByUserId: adminId,
      courtId: court.id,
    });
    await prisma.tournament.update({
      where: { id: tournament.id },
      data: { status: "CANCELLED" },
    });

    const schedule = await getCourtSchedule(club.id);
    expect(schedule.queues[0].entries).toEqual([]);
    expect(schedule.warnings).toEqual([]);
  });

  it("warns when two courts both have the same player on now", async () => {
    const { club, adminId, tournament } = await setup();
    const courtA = await addCourt({ clubId: club.id, requestedByUserId: adminId });
    const courtB = await addCourt({ clubId: club.id, requestedByUserId: adminId });
    const [m1, m2] = tournament.matches;
    // Assigning a clash is refused (see courtService), so build one the way it
    // arises for real: two matches on two courts that later share a player,
    // e.g. because a queue advanced into it.
    await assignMatchCourt({ matchId: m1.id, requestedByUserId: adminId, courtId: courtA.id });
    await assignMatchCourt({ matchId: m2.id, requestedByUserId: adminId, courtId: courtB.id });
    await prisma.match.update({ where: { id: m2.id }, data: { entrantAId: m1.entrantAId } });

    const { warnings } = await getCourtSchedule(club.id);
    expect(warnings.map((w) => w.kind)).toContain("double-booked");
    const clash = warnings.find((w) => w.kind === "double-booked");
    expect(clash?.playerName).toBeTruthy();
    expect(clash?.courts).toEqual(["Court 1", "Court 2"]);
  });

  describe("matches whose time has run out", () => {
    /** Both round-1 matches on one court, a session 18:00-21:00 with 20-minute matches. */
    async function timed() {
      const { club, adminId, tournament } = await setup();
      const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
      const [m1, m2] = tournament.matches;
      await assignMatchCourt({ matchId: m1.id, requestedByUserId: adminId, courtId: court.id });
      await assignMatchCourt({ matchId: m2.id, requestedByUserId: adminId, courtId: court.id });
      // Put on the court the day before the session, so it opens the court at 18:00.
      await prisma.match.updateMany({
        where: { id: { in: [m1.id, m2.id] } },
        data: { courtAssignedAt: new Date("2030-01-01T09:00:00Z") },
      });
      await prisma.tournament.update({
        where: { id: tournament.id },
        data: {
          matchMinutes: 20,
          timeZone: "UTC",
          sessions: { create: [{ date: "2030-01-02", startTime: "18:00", endTime: "21:00" }] },
        },
      });
      return { club, adminId, court, m1, m2, tournament };
    }
    const at = (time: string) => Date.parse(`2030-01-02T${time}:00Z`);

    it("keeps the first match on court while its allotted time lasts", async () => {
      const { club, m1, m2 } = await timed();
      const [queue] = (await getCourtSchedule(club.id, undefined, at("18:10"))).queues;
      expect(queue.entries.map((e) => [e.matchId, e.position, !!e.overdue])).toEqual([
        [m1.id, 0, false],
        [m2.id, 1, false],
      ]);
    });

    it("moves on to the next match when the time is up, scored or not", async () => {
      const { club, m1, m2 } = await timed();
      const [queue] = (await getCourtSchedule(club.id, undefined, at("18:25"))).queues;
      expect(queue.entries.map((e) => [e.matchId, e.position, !!e.overdue])).toEqual([
        [m1.id, -1, true],
        [m2.id, 0, false],
      ]);
      expect(queuePositionLabel(-1)).toBe("overdue");
    });

    it("keeps an overdue match out of the warnings: the court has moved on", async () => {
      const { club, m1, m2 } = await timed();
      // The same player is in the overdue match and the one now on court.
      await prisma.match.update({ where: { id: m2.id }, data: { entrantAId: m1.entrantAId } });
      const { warnings } = await getCourtSchedule(club.id, undefined, at("18:25"));
      expect(warnings).toEqual([]);
    });

    it("behaves as before when the tournament has no session under way", async () => {
      const { club, m1, m2 } = await timed();
      const [queue] = (await getCourtSchedule(club.id, undefined, at("22:00"))).queues;
      expect(queue.entries.map((e) => [e.matchId, e.position, !!e.overdue])).toEqual([
        [m1.id, 0, false],
        [m2.id, 1, false],
      ]);
    });
  });
});

describe("findTimeClashes", () => {
  const MIN = 60_000;
  const t = (startMin: number, endMin: number) => ({
    startMs: startMin * MIN,
    endMs: endMin * MIN,
    status: "upcoming" as const,
  });

  it("flags a player booked into two matches whose times overlap on different courts", () => {
    const queues = [
      queue("Court 1", [entry("m1", 1, ["a"], ["b"])]),
      queue("Court 2", [entry("m2", 1, ["c"], ["a"])]),
    ];
    const warnings = findTimeClashes(
      queues,
      new Map([
        ["m1", t(10, 30)],
        ["m2", t(20, 40)],
      ]),
    );
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({
      kind: "double-booked",
      playerName: "A",
      courts: ["Court 1", "Court 2"],
      matchIds: ["m1", "m2"],
    });
    expect(warnings[0].message).toBe("A is booked in two matches at the same time (Court 1 and Court 2).");
  });

  it("is quiet for matches that follow each other, or share no player", () => {
    const queues = [
      queue("Court 1", [entry("m1", 0, ["a"], ["b"])]),
      queue("Court 2", [entry("m2", 0, ["a"], ["c"]), entry("m3", 1, ["d"], ["e"])]),
    ];
    // m1 and m2 share A but m2 starts as m1 ends; m3 overlaps m1 but shares nobody.
    const timings = new Map([
      ["m1", t(0, 20)],
      ["m2", t(20, 40)],
      ["m3", t(10, 30)],
    ]);
    expect(findTimeClashes(queues, timings)).toEqual([]);
  });

  it("never compares matches on the same court: it plays them in turn", () => {
    const queues = [queue("Court 1", [entry("m1", 0, ["a"], ["b"]), entry("m2", 1, ["a"], ["c"])])];
    expect(
      findTimeClashes(queues, new Map([["m1", t(0, 20)], ["m2", t(10, 30)]])),
    ).toEqual([]);
  });

  it("ignores matches that can't be timed", () => {
    const queues = [
      queue("Court 1", [entry("m1", 0, ["a"], ["b"])]),
      queue("Court 2", [entry("m2", 0, ["a"], ["c"])]),
    ];
    expect(findTimeClashes(queues, new Map([["m1", t(0, 20)]]))).toEqual([]);
  });
});
