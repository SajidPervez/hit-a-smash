import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { addCourt } from "@/server/clubs/courtService";
import {
  computeTournamentPlan,
  formatPlannedDateTime,
  formatPlannedSessionRange,
  formatPlannedTime,
  getTournamentPlan,
  type PlanMatchRow,
  type PlanTournament,
} from "./tournamentPlan";
import { TournamentFormat } from "@/generated/prisma/enums";
import { createAndFinalizeTournament } from "./testHelpers";

const SESSION = {
  id: "s1",
  date: "2026-11-02",
  startTime: "18:00",
  endTime: "19:00",
};
const COURTS = [
  { id: "c1", label: "Court 1" },
  { id: "c2", label: "Court 2" },
];
// Before the session, in UTC (the tests use timeZone "UTC").
const NOW = Date.parse("2026-11-02T12:00:00Z");

let seq = 0;
const match = (overrides: Partial<PlanMatchRow> = {}): PlanMatchRow => ({
  id: `m${String(seq++).padStart(3, "0")}`,
  round: 1,
  stage: null,
  courtId: null,
  decided: false,
  bye: false,
  underway: false,
  playerIds: [],
  ...overrides,
});

const tournament = (overrides: Partial<PlanTournament> = {}): PlanTournament => ({
  structure: "SINGLE_ELIMINATION",
  knockoutCutoff: null,
  matchMinutes: 20,
  timeZone: "UTC",
  repeatWeekdays: null,
  ...overrides,
});

const compute = (
  matches: PlanMatchRow[],
  t: Partial<PlanTournament> = {},
  extra: { courts?: typeof COURTS; sessions?: (typeof SESSION)[]; nowMs?: number } = {},
) =>
  computeTournamentPlan({
    tournament: tournament(t),
    sessions: extra.sessions ?? [SESSION],
    courts: extra.courts ?? COURTS,
    matches,
    nowMs: extra.nowMs ?? NOW,
  });

describe("computeTournamentPlan: when there is nothing to plan", () => {
  it("is unplanned without minutes per match or without sessions", () => {
    expect(compute([match()], { matchMinutes: null })).toEqual({ status: "unplanned" });
    expect(compute([match()], {}, { sessions: [] })).toEqual({ status: "unplanned" });
  });

  it("asks for courts when the club has none", () => {
    expect(compute([match()], {}, { courts: [] })).toMatchObject({
      status: "no-courts",
      matchMinutes: 20,
    });
  });
});

describe("computeTournamentPlan: single elimination", () => {
  it("projects the later rounds from the drawn round, so the estimate covers the whole bracket", () => {
    // 8 players: 4 quarterfinals drawn, then 2 semifinals and a final to come.
    const quarters = Array.from({ length: 4 }, () => match({ round: 1 }));
    const plan = compute(quarters);
    if (plan.status !== "planned") throw new Error("expected a plan");

    expect(plan.remainingMatches).toBe(7);
    // 3 slots x 2 courts = 6 fit tonight; with the round barriers the
    // quarters take 2 slots, semis 1, and the final needs a fourth slot.
    expect(plan.placedInConfigured).toBe(6);
    expect(plan.extraSessions).toBe(1);
    expect(plan.sessionsNeeded).toBe(2);
    expect(plan.daysNeeded).toBe(2);
    expect(Object.keys(plan.byMatchId)).toHaveLength(4);
  });

  it("projects an odd bracket's byes away", () => {
    // 6 players: 3 first-round pairings, the next round has 1 real match + a bye.
    const round1 = Array.from({ length: 3 }, () => match({ round: 1 }));
    const plan = compute(round1);
    if (plan.status !== "planned") throw new Error("expected a plan");
    // 3 drawn + 1 (semi with a bye) + 1 final.
    expect(plan.remainingMatches).toBe(5);
  });

  it("projects nothing once only the final is left", () => {
    const plan = compute([match({ round: 3 })]);
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.remainingMatches).toBe(1);
  });

  it("leaves decided matches and byes out", () => {
    const plan = compute([
      match({ round: 1, decided: true }),
      match({ round: 1, bye: true, decided: true }),
      match({ round: 1 }),
      match({ round: 1 }),
    ]);
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(Object.keys(plan.byMatchId)).toHaveLength(2);
    // 4 pairings in round 1 -> 2 semis + 1 final to come.
    expect(plan.remainingMatches).toBe(5);
  });
});

describe("computeTournamentPlan: group and knockout", () => {
  it("plans every group match and projects the bracket before it is drawn", () => {
    // Four teams: 6 group matches, then a top-4 knockout (2 semis + final).
    const group = Array.from({ length: 6 }, (_, i) =>
      match({ round: Math.floor(i / 2) + 1, stage: "GROUP" }),
    );
    const plan = compute(group, {
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.remainingMatches).toBe(9);
    expect(Object.keys(plan.byMatchId)).toHaveLength(6);
  });

  it("projects from the knockout rounds once they are drawn, not from the cutoff", () => {
    const decidedGroup = Array.from({ length: 6 }, () =>
      match({ round: 1, stage: "GROUP", decided: true }),
    );
    const semis = [
      match({ round: 1, stage: "KNOCKOUT" }),
      match({ round: 1, stage: "KNOCKOUT" }),
    ];
    const plan = compute([...decidedGroup, ...semis], {
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.remainingMatches).toBe(3); // 2 semis + the final
  });

  it("keeps knockout round 1 behind the group stage rather than mixing them", () => {
    const group = [
      match({ round: 1, stage: "GROUP", playerIds: ["a", "b"] }),
      match({ round: 2, stage: "GROUP", playerIds: ["c", "d"] }),
    ];
    const plan = compute(group, {
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 2,
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.remainingMatches).toBe(3); // 2 group + the final
  });
});

describe("computeTournamentPlan: times", () => {
  it("reads sessions as wall-clock in the tournament's timezone", () => {
    const plan = compute([match()], { timeZone: "Europe/London" }, {
      nowMs: Date.parse("2026-07-01T10:00:00Z"),
      sessions: [{ ...SESSION, date: "2026-07-01" }],
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    const [planned] = Object.values(plan.byMatchId);
    // 18:00 BST is 17:00 UTC.
    expect(new Date(planned.startMs).toISOString()).toBe("2026-07-01T17:00:00.000Z");
    expect(formatPlannedTime(planned.startMs, "Europe/London")).toBe("~6:00 PM");
    expect(formatPlannedDateTime(planned.startMs, "Europe/London")).toBe(
      "Wed, Jul 1, ~6:00 PM",
    );
  });

  it("shows the day only when the time is not today", () => {
    const ms = Date.parse("2026-07-01T17:00:00Z"); // 6 PM Wednesday in London
    const sameDay = Date.parse("2026-07-01T09:00:00Z");
    const dayBefore = Date.parse("2026-06-30T09:00:00Z");
    expect(formatPlannedTime(ms, "Europe/London", sameDay)).toBe("~6:00 PM");
    expect(formatPlannedTime(ms, "Europe/London", dayBefore)).toBe("Wed, Jul 1 ~6:00 PM");
    expect(formatPlannedTime(ms, "Europe/London")).toBe("~6:00 PM");
    // Late evening UTC is already tomorrow in Singapore.
    const lateUtc = Date.parse("2026-07-01T17:30:00Z");
    expect(formatPlannedTime(ms, "Asia/Singapore", lateUtc)).toBe("~1:00 AM");
    expect(formatPlannedTime(ms, "Asia/Singapore", dayBefore)).toBe("Thu, Jul 2 ~1:00 AM");
  });

  it("repeats the last session's hours on projected days", () => {
    const quarters = Array.from({ length: 4 }, () => match({ round: 1 }));
    const plan = compute(quarters, { timeZone: "Europe/London" }, {
      nowMs: Date.parse("2026-10-20T10:00:00Z"),
      // Last session is Sat 24 Oct (BST). The projected day, Sun 25 Oct, is the
      // day the clocks go back; it still starts at 18:00 local.
      sessions: [{ ...SESSION, date: "2026-10-24" }],
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.extraSessions).toBe(1);
    expect(plan.daysNeeded).toBe(2);
    // 18:00 GMT on the 25th is 18:00Z; the day before 18:00 BST was 17:00Z.
    expect(plan.endsAtMs).toBe(Date.parse("2026-10-25T18:20:00Z"));
  });

  it("flags back-to-back matches for admins", () => {
    const plan = compute(
      [
        match({ playerIds: ["p1", "p2"] }),
        match({ playerIds: ["p1", "p3"] }),
      ],
      {},
      { courts: [COURTS[0]] },
    );
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.restWarningMatchIds).toHaveLength(1);
  });
});

describe("computeTournamentPlan: sessions", () => {
  it("gives each session's slots across all courts and the matches planned in it", () => {
    // 8 players: 4 quarterfinals drawn, then 2 semis and a final to come.
    const quarters = Array.from({ length: 4 }, () => match({ round: 1 }));
    const plan = compute(quarters);
    if (plan.status !== "planned") throw new Error("expected a plan");

    // 3 slots x 2 courts = 6 here: 4 quarters + 2 semis. The final needs a projected session.
    expect(plan.sessions).toEqual([
      { startMs: Date.parse("2026-11-02T18:00:00Z"), endMs: Date.parse("2026-11-02T19:00:00Z"), projected: false, slotsLeft: 6, planned: 6 },
      { startMs: Date.parse("2026-11-03T18:00:00Z"), endMs: Date.parse("2026-11-03T19:00:00Z"), projected: true, slotsLeft: 6, planned: 1 },
    ]);
  });

  it("doesn't count an overdue match: it is assumed finished", () => {
    const plan = compute([match({ round: 1, stage: "GROUP", timing: "overdue" }), match({ round: 1, stage: "GROUP" })], {
      structure: "GROUP_KNOCKOUT",
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.sessions.map((s) => s.planned)).toEqual([1]);
  });

  it("puts projected sessions on the club's weekdays", () => {
    const group = Array.from({ length: 15 }, () => match({ round: 1, stage: "GROUP" }));
    const plan = compute(group, { structure: "GROUP_KNOCKOUT", repeatWeekdays: [3] }, {
      sessions: [{ ...SESSION, date: "2026-11-04" }],
      nowMs: Date.parse("2026-11-03T12:00:00Z"),
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.sessions.map((s) => [new Date(s.startMs).toISOString().slice(0, 10), s.projected])).toEqual([
      ["2026-11-04", false],
      ["2026-11-11", true],
      ["2026-11-18", true],
    ]);
  });

  it("labels a session's day and hours in the tournament's timezone", () => {
    expect(
      formatPlannedSessionRange(
        Date.parse("2026-10-31T09:30:00Z"),
        Date.parse("2026-10-31T12:30:00Z"),
        "Australia/Melbourne",
      ),
    ).toBe("Sat, Oct 31, 8:30 PM to 11:30 PM");
  });
});

describe("computeTournamentPlan: a match whose time ran out", () => {
  const ids = (plan: ReturnType<typeof compute>) =>
    plan.status === "planned" ? Object.keys(plan.byMatchId) : [];

  it("is assumed finished: left out of the plan so it holds up nothing", () => {
    const overdue = match({ round: 1, courtId: "c1", timing: "overdue" });
    const next = match({ round: 1, courtId: "c1" });
    const plan = compute([overdue, next], {}, { courts: [COURTS[0]] });
    if (plan.status !== "planned") throw new Error("expected a plan");

    expect(ids(plan)).toEqual([next.id]);
    // The next match is planned from now, not behind the overdue one.
    expect(plan.byMatchId[next.id].startMs).toBe(Date.parse("2026-11-02T18:00:00Z"));
  });

  it("doesn't count toward the matches still to play", () => {
    // A group stage, so nothing is projected after it.
    const group = { structure: "GROUP_KNOCKOUT" as const };
    const withOverdue = compute(
      [
        match({ round: 1, stage: "GROUP", timing: "overdue" }),
        match({ round: 1, stage: "GROUP" }),
      ],
      group,
    );
    const alone = compute([match({ round: 1, stage: "GROUP" })], group);
    if (withOverdue.status !== "planned" || alone.status !== "planned") {
      throw new Error("expected plans");
    }
    expect(withOverdue.remainingMatches).toBe(1);
    expect(withOverdue.remainingMatches).toBe(alone.remainingMatches);
  });

  it("treats a running match as holding its court until it ends", () => {
    const running = match({ round: 1, courtId: "c1", timing: "running" });
    const queued = match({ round: 1, courtId: "c1" });
    // Mid-session, so the first slot starts now.
    const plan = compute([running, queued], {}, {
      courts: [COURTS[0]],
      nowMs: Date.parse("2026-11-02T18:05:00Z"),
    });
    if (plan.status !== "planned") throw new Error("expected a plan");
    expect(plan.byMatchId[running.id].startMs).toBe(Date.parse("2026-11-02T18:05:00Z"));
    expect(plan.byMatchId[queued.id].startMs).toBe(Date.parse("2026-11-02T18:25:00Z"));
  });
});

describe("computeTournamentPlan: an admin's play order", () => {
  it("plans a match an admin moved ahead before earlier-round matches", () => {
    const early = match({ round: 1, stage: "GROUP" });
    const late = match({ round: 9, stage: "GROUP", playRank: 0 });
    const plan = compute([early, late], { structure: "GROUP_KNOCKOUT" }, { courts: [COURTS[0]] });
    if (plan.status !== "planned") throw new Error("expected a plan");

    expect(plan.byMatchId[late.id].startMs).toBeLessThan(plan.byMatchId[early.id].startMs);
  });

  it("keeps round order for matches nobody moved", () => {
    const early = match({ round: 1, stage: "GROUP" });
    const late = match({ round: 9, stage: "GROUP" });
    const plan = compute([late, early], { structure: "GROUP_KNOCKOUT" }, { courts: [COURTS[0]] });
    if (plan.status !== "planned") throw new Error("expected a plan");

    expect(plan.byMatchId[early.id].startMs).toBeLessThan(plan.byMatchId[late.id].startMs);
  });
});

describe("computeTournamentPlan: which days extra sessions fall on", () => {
  // 15 group matches, 6 fit in a session (3 slots x 2 courts): one real
  // session on Wednesday 4 Nov, then two more are needed (6, then 3).
  const group = () =>
    Array.from({ length: 15 }, () => match({ round: 1, stage: "GROUP" }));
  const wednesday = { ...SESSION, date: "2026-11-04" };
  const plan = (repeatWeekdays: number[] | null, nowMs = Date.parse("2026-11-03T12:00:00Z")) => {
    const result = compute(
      group(),
      { structure: "GROUP_KNOCKOUT", repeatWeekdays },
      { sessions: [wednesday], nowMs },
    );
    if (result.status !== "planned") throw new Error("expected a plan");
    return result;
  };
  const endsAt = (p: ReturnType<typeof plan>) => new Date(p.endsAtMs!).toISOString();

  it("projects the following days when no weekdays are chosen (every day)", () => {
    const result = plan(null);
    expect(result.extraSessions).toBe(2);
    expect(result.daysNeeded).toBe(3);
    expect(endsAt(result)).toBe("2026-11-06T18:40:00.000Z"); // Thu 5th, Fri 6th
  });

  it("projects the same weekday in the following weeks for a Wednesday-only club", () => {
    const result = plan([3]);
    expect(result.extraSessions).toBe(2);
    expect(result.daysNeeded).toBe(3);
    expect(result.repeatWeekdays).toEqual([3]);
    expect(endsAt(result)).toBe("2026-11-18T18:40:00.000Z"); // Wed 11th, Wed 18th
  });

  it("labels the same slot on two different Wednesdays differently", () => {
    const nowMs = Date.parse("2026-11-03T12:00:00Z");
    const result = plan([3], nowMs);
    const slotStarts = Object.values(result.byMatchId).map((m) => m.startMs);
    const thisWeek = Date.parse("2026-11-04T18:40:00Z");
    const nextWeek = Date.parse("2026-11-11T18:40:00Z");
    expect(slotStarts).toContain(thisWeek);
    expect(slotStarts).toContain(nextWeek);
    // Same weekday and clock time a week apart: must not read as a double-booking.
    expect(formatPlannedTime(thisWeek, "UTC", nowMs)).not.toBe(
      formatPlannedTime(nextWeek, "UTC", nowMs),
    );
  });

  it("alternates between several weekdays", () => {
    // Wednesday 4th is real, then Saturday 7th and Wednesday 11th.
    expect(endsAt(plan([3, 6]))).toBe("2026-11-11T18:40:00.000Z");
  });

  it("only projects sessions still ahead, on the allowed weekday", () => {
    // Thursday 12th: the real Wednesday session is over and so is the 11th.
    const result = plan([3], Date.parse("2026-11-12T12:00:00Z"));
    expect(result.placedInConfigured).toBe(0);
    expect(result.extraSessions).toBe(3);
    expect(endsAt(result)).toBe("2026-12-02T18:40:00.000Z"); // 18th, 25th, 2 Dec
  });
});

describe("getTournamentPlan", () => {
  it("plans a real tournament's drawn matches and projects its later rounds", async () => {
    const club = await prisma.club.create({
      data: { name: "Plan Club", inviteCode: `CODE${Math.random()}` },
    });
    const memberships: { id: string }[] = [];
    let adminId = "";
    for (let i = 0; i < 4; i++) {
      const user = await signUp({
        email: `plan${i}-${Math.random()}@example.com`,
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
    await addCourt({ clubId: club.id, requestedByUserId: adminId });
    await addCourt({ clubId: club.id, requestedByUserId: adminId });
    const { id: tournamentId } = await createAndFinalizeTournament({
      clubId: club.id,
      requestedByUserId: adminId,
      format: TournamentFormat.SINGLES,
      memberIds: memberships.map((m) => m.id),
    });

    // Nothing planned until the admin configures sessions.
    expect(await getTournamentPlan(tournamentId, new Date(NOW))).toEqual({
      status: "unplanned",
    });

    await prisma.tournament.update({
      where: { id: tournamentId },
      data: {
        matchMinutes: 20,
        timeZone: "UTC",
        sessions: { create: [{ date: "2026-11-02", startTime: "18:00", endTime: "19:00" }] },
      },
    });

    const plan = await getTournamentPlan(tournamentId, new Date(NOW));
    if (plan.status !== "planned") throw new Error("expected a plan");
    // 4 players: 2 semifinals drawn + the final projected.
    expect(plan.remainingMatches).toBe(3);
    expect(Object.keys(plan.byMatchId)).toHaveLength(2);
    expect(plan.sessionsNeeded).toBe(1);
    expect(plan.endsAtMs).toBe(Date.parse("2026-11-02T18:40:00Z"));
  });
});
