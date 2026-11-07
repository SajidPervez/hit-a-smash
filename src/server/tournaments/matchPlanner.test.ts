import { describe, expect, it } from "vitest";
import {
  comparePlanPriority,
  planSchedule,
  type PlanInput,
  type PlanItem,
} from "./matchPlanner";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** A Monday 18:00 UTC. */
const T0 = Date.UTC(2026, 10, 2, 18, 0);

const session = (id: string, startMs: number, minutes: number) => ({
  id,
  startMs,
  endMs: startMs + minutes * MIN,
});

let counter = 0;
const item = (overrides: Partial<PlanItem> & { id: string }): PlanItem => ({
  phase: 0,
  round: 1,
  order: counter++,
  playerIds: [],
  pinnedCourtId: null,
  inProgress: false,
  projected: false,
  ...overrides,
});

const plan = (overrides: Partial<PlanInput> & Pick<PlanInput, "items">) =>
  planSchedule({
    nowMs: T0 - HOUR,
    sessions: [session("s1", T0, 60)],
    matchMinutes: 20,
    courtIds: ["c1", "c2"],
    ...overrides,
  });

const slotOf = (result: ReturnType<typeof plan>, id: string) => {
  const placement = result.placements.find((p) => p.itemId === id);
  return placement ? (placement.startMs - T0) / MIN : undefined;
};
const courtOf = (result: ReturnType<typeof plan>, id: string) =>
  result.placements.find((p) => p.itemId === id)?.courtId;

describe("comparePlanPriority", () => {
  it("orders by phase, then round, then creation order", () => {
    const a = { phase: 0, round: 3, order: 9 };
    const b = { phase: 1, round: 1, order: 0 };
    const c = { phase: 0, round: 3, order: 10 };
    expect([c, b, a].sort(comparePlanPriority)).toEqual([a, c, b]);
  });
});

describe("comparePlanPriority: an admin's rank", () => {
  it("puts ranked items first within a phase, whatever their round, lowest rank first", () => {
    const early = { phase: 0, round: 1, order: 0 };
    const lateRank1 = { phase: 0, round: 9, order: 40, rank: 1 };
    const lateRank0 = { phase: 0, round: 8, order: 39, rank: 0 };
    expect([early, lateRank1, lateRank0].sort(comparePlanPriority)).toEqual([
      lateRank0,
      lateRank1,
      early,
    ]);
  });

  it("still keeps an earlier phase ahead of a ranked item in a later one", () => {
    const group = { phase: 0, round: 5, order: 3 };
    const knockout = { phase: 1, round: 1, order: 0, rank: 0 };
    expect([knockout, group].sort(comparePlanPriority)).toEqual([group, knockout]);
  });
});

describe("planSchedule: an admin's rank on a court's queue", () => {
  it("queues a ranked match ahead of earlier-round matches on the same court", () => {
    const result = plan({
      items: [
        item({ id: "round1", round: 1, pinnedCourtId: "c1" }),
        item({ id: "round2", round: 2, pinnedCourtId: "c1" }),
        item({ id: "round9-moved", round: 9, rank: 0, pinnedCourtId: "c1" }),
      ],
    });
    expect(slotOf(result, "round9-moved")).toBe(0);
    expect(slotOf(result, "round1")).toBe(20);
    expect(slotOf(result, "round2")).toBe(40);
  });
});

describe("planSchedule capacity", () => {
  it("fills every court in every slot, then spills into projected sessions", () => {
    const items = Array.from({ length: 8 }, (_, i) => item({ id: `m${i}` }));
    const result = plan({ items });

    // 60 minutes / 20 = 3 slots x 2 courts = 6 matches in the real session.
    expect(result.placedInConfigured).toBe(6);
    expect(result.unplacedIds).toEqual([]);
    expect(result.placements.filter((p) => p.sessionId === null)).toHaveLength(2);
    expect(result.sessionsNeeded).toBe(2);
    expect(result.extraSessions).toBe(1);
    expect(result.daysNeeded).toBe(2);
    // The projected session repeats the last one the next day.
    expect(slotOf(result, "m6")).toBe(DAY / MIN);
  });

  it("never lets a match straddle the end of a session", () => {
    const result = plan({
      sessions: [session("s1", T0, 50)],
      items: Array.from({ length: 4 }, (_, i) => item({ id: `m${i}` })),
    });
    // 50 minutes holds two 20-minute slots (4 matches on 2 courts), not 2.5.
    expect(result.placedInConfigured).toBe(4);
    expect(Math.max(...result.placements.map((p) => p.endMs))).toBeLessThanOrEqual(
      T0 + 40 * MIN,
    );
  });

  it("reports the session count and finish time when everything fits", () => {
    const result = plan({ items: [item({ id: "a" }), item({ id: "b" })] });
    expect(result.sessionsNeeded).toBe(1);
    expect(result.extraSessions).toBe(0);
    expect(result.endsAtMs).toBe(T0 + 20 * MIN);
  });

  it("uses a custom day key and projection when given", () => {
    const result = plan({
      items: Array.from({ length: 8 }, (_, i) => item({ id: `m${i}` })),
      dayKey: () => "same-day",
    });
    expect(result.daysNeeded).toBe(1);
    expect(result.sessionsNeeded).toBe(2);

    const shifted = plan({
      items: Array.from({ length: 8 }, (_, i) => item({ id: `m${i}` })),
      projectSession: (base) => ({
        startMs: base.startMs + 7 * DAY,
        endMs: base.endMs + 7 * DAY,
      }),
    });
    expect(slotOf(shifted, "m6")).toBe((7 * DAY) / MIN);
  });
});

describe("planSchedule players", () => {
  it("never puts a player in two matches in the same slot", () => {
    const result = plan({
      items: [
        item({ id: "a", playerIds: ["p1", "p2"] }),
        item({ id: "b", playerIds: ["p1", "p3"] }),
        item({ id: "c", playerIds: ["p4", "p5"] }),
      ],
    });
    expect(slotOf(result, "a")).toBe(0);
    expect(slotOf(result, "c")).toBe(0);
    expect(slotOf(result, "b")).not.toBe(0);
  });

  it("leaves a rest slot between a player's matches when it can", () => {
    const result = plan({
      courtIds: ["c1"],
      items: [
        item({ id: "a", playerIds: ["p1", "p2"] }),
        item({ id: "b", playerIds: ["p1", "p3"] }),
        item({ id: "c", playerIds: ["p4", "p5"] }),
        item({ id: "d", playerIds: ["p6", "p7"] }),
      ],
    });
    // b is held back behind c so p1 gets a slot off.
    expect(["a", "c", "b"].map((id) => slotOf(result, id))).toEqual([0, 20, 40]);
    expect(result.placements.every((p) => !p.restWarning)).toBe(true);
  });

  it("relaxes the rest rule rather than leave a court idle, and says so", () => {
    const result = plan({
      courtIds: ["c1"],
      items: [
        item({ id: "a", playerIds: ["p1", "p2"] }),
        item({ id: "b", playerIds: ["p1", "p3"] }),
      ],
    });
    expect(slotOf(result, "b")).toBe(20);
    expect(result.placements.find((p) => p.itemId === "b")?.restWarning).toBe(true);
    expect(result.placements.find((p) => p.itemId === "a")?.restWarning).toBe(false);
  });

  it("does not count rest across a gap between sessions", () => {
    const result = plan({
      courtIds: ["c1"],
      sessions: [session("s1", T0, 20), session("s2", T0 + DAY, 20)],
      items: [
        item({ id: "a", playerIds: ["p1", "p2"] }),
        item({ id: "b", playerIds: ["p1", "p3"] }),
      ],
    });
    expect(courtOf(result, "b")).toBe("c1");
    expect(slotOf(result, "b")).toBe(DAY / MIN);
    expect(result.placements.find((p) => p.itemId === "b")?.restWarning).toBe(false);
  });
});

describe("planSchedule phases", () => {
  it("starts a later phase only after the earlier one has finished", () => {
    const result = plan({
      items: [
        item({ id: "r1", phase: 0, round: 1 }),
        item({ id: "r2", phase: 1, round: 2, projected: true }),
      ],
    });
    // Two free courts, but round 2 doesn't exist until round 1 is decided.
    expect(slotOf(result, "r1")).toBe(0);
    expect(slotOf(result, "r2")).toBe(20);
  });

  it("holds a whole later phase behind the slowest match of the earlier one", () => {
    const result = plan({
      courtIds: ["c1"],
      items: [
        item({ id: "a", phase: 0 }),
        item({ id: "b", phase: 0 }),
        item({ id: "c", phase: 1 }),
      ],
    });
    expect(["a", "b", "c"].map((id) => slotOf(result, id))).toEqual([0, 20, 40]);
  });
});

describe("planSchedule courts", () => {
  it("keeps matches an admin queued on a court in that court, in order", () => {
    const result = plan({
      items: [
        item({ id: "q1", pinnedCourtId: "c2" }),
        item({ id: "q2", pinnedCourtId: "c2" }),
        item({ id: "free" }),
      ],
    });
    expect(courtOf(result, "q1")).toBe("c2");
    expect(courtOf(result, "q2")).toBe("c2");
    expect(slotOf(result, "q1")).toBe(0);
    expect(slotOf(result, "q2")).toBe(20);
    expect(courtOf(result, "free")).toBe("c1");
    expect(result.placements.find((p) => p.itemId === "q1")?.suggestedCourt).toBe(false);
    expect(result.placements.find((p) => p.itemId === "free")?.suggestedCourt).toBe(true);
  });

  it("treats a pin to an unknown court as no pin", () => {
    const result = plan({ items: [item({ id: "a", pinnedCourtId: "gone" })] });
    expect(slotOf(result, "a")).toBe(0);
  });

  it("places nothing, and says so, when there are no courts or no sessions", () => {
    const items = [item({ id: "a" }), item({ id: "b" })];
    const noCourts = plan({ items, courtIds: [] });
    expect(noCourts.placements).toEqual([]);
    expect(noCourts.unplacedIds).toEqual(["a", "b"]);
    const noSessions = plan({ items, sessions: [] });
    expect(noSessions.unplacedIds).toEqual(["a", "b"]);
    expect(plan({ items: [] }).unplacedIds).toEqual([]);
  });
});

describe("planSchedule re-flow", () => {
  it("starts the session under way from now, not from its opening", () => {
    const result = plan({
      nowMs: T0 + 25 * MIN,
      items: [item({ id: "a" })],
    });
    expect(result.placements[0].startMs).toBe(T0 + 25 * MIN);
  });

  it("gives a match under way the first slot on its own court", () => {
    const now = T0 + 10 * MIN;
    const result = plan({
      nowMs: now,
      items: [
        item({ id: "live", inProgress: true, pinnedCourtId: "c2", playerIds: ["p1"] }),
        item({ id: "next", playerIds: ["p1"] }),
        item({ id: "other", playerIds: ["p9"] }),
      ],
    });
    const live = result.placements.find((p) => p.itemId === "live")!;
    expect(live.courtId).toBe("c2");
    expect(live.startMs).toBe(now);
    // p1 is still on court, so their next match waits a slot; the other
    // match takes the free court straight away.
    expect(result.placements.find((p) => p.itemId === "other")?.startMs).toBe(now);
    expect(result.placements.find((p) => p.itemId === "next")?.startMs).toBe(
      now + 20 * MIN,
    );
  });

  it("queues extra matches under way behind the courts instead of dropping them", () => {
    const result = plan({
      courtIds: ["c1"],
      items: [
        item({ id: "live1", inProgress: true }),
        item({ id: "live2", inProgress: true }),
      ],
    });
    expect(result.unplacedIds).toEqual([]);
    expect(result.placements).toHaveLength(2);
  });

  it("pulls the remaining matches earlier as time passes and sessions end", () => {
    const items = [item({ id: "a" }), item({ id: "b" }), item({ id: "c" })];
    const before = plan({ items, courtIds: ["c1"] });
    expect(slotOf(before, "c")).toBe(40);

    // Both earlier matches finished, so only c is left: it moves up to the start.
    const after = plan({ items: [items[2]], courtIds: ["c1"] });
    expect(slotOf(after, "c")).toBe(0);
  });

  it("moves everything to a projected session once the real ones are over", () => {
    const result = plan({
      nowMs: T0 + 2 * HOUR,
      items: [item({ id: "a" })],
    });
    expect(result.placedInConfigured).toBe(0);
    expect(result.extraSessions).toBe(1);
    expect(result.placements[0].startMs).toBe(T0 + DAY);
  });

  it("skips projected days that are already in the past", () => {
    const result = plan({
      nowMs: T0 + 3 * DAY + 30 * MIN,
      items: [item({ id: "a" })],
    });
    // Day 3's repeat is under way at 30 minutes in, so it starts from now.
    expect(result.placements[0].startMs).toBe(T0 + 3 * DAY + 30 * MIN);
  });
});

describe("planSchedule determinism", () => {
  it("gives the same plan for the same input", () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      item({ id: `m${i}`, playerIds: [`p${i % 5}`, `p${(i + 2) % 5}`] }),
    );
    expect(plan({ items })).toEqual(plan({ items }));
  });
});

describe("planSchedule: how full each session is", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => item({ id: `m${i}` }));
  const summary = (result: ReturnType<typeof plan>) =>
    result.sessions.map((s) => [s.sessionId, s.projected, s.capacitySlots, s.placed]);

  it("reports each session's room per court and how many matches it gets", () => {
    // 3 slots x 2 courts = 6 matches in the real session; the other 2 spill over.
    const result = plan({ items: many(8) });
    expect(summary(result)).toEqual([
      ["s1", false, 3, 6],
      [null, true, 3, 2],
    ]);
  });

  it("shows a session the plan never needed to open, with all of its room left", () => {
    const result = plan({
      sessions: [session("s1", T0, 60), session("s2", T0 + DAY, 60)],
      items: many(2),
    });
    expect(summary(result)).toEqual([
      ["s1", false, 3, 2],
      ["s2", false, 3, 0],
    ]);
  });

  it("counts the room left in a session that is under way from now", () => {
    // 25 minutes in: 35 minutes left holds one more 20-minute slot.
    const result = plan({ nowMs: T0 + 25 * MIN, items: many(1) });
    expect(summary(result)).toEqual([["s1", false, 1, 1]]);
  });

  it("leaves out sessions that are already over, and a projected one nothing uses", () => {
    const result = plan({
      nowMs: T0 + 2 * HOUR,
      sessions: [session("past", T0, 60)],
      items: many(1),
    });
    expect(summary(result)).toEqual([[null, true, 3, 1]]);
    // Plenty of room: no projected session at all.
    const roomy = plan({ items: many(2) });
    expect(roomy.sessions.every((s) => !s.projected)).toBe(true);
  });

  it("is empty when nothing could be planned", () => {
    expect(plan({ items: many(2), courtIds: [] }).sessions).toEqual([]);
    expect(plan({ items: many(2), sessions: [] }).sessions).toEqual([]);
    expect(plan({ items: [] }).sessions).toEqual([]);
  });

  it("totals the sessions' matches to everything placed", () => {
    const result = plan({ items: many(8) });
    expect(result.sessions.reduce((sum, s) => sum + s.placed, 0)).toBe(
      result.placements.length,
    );
  });
});
