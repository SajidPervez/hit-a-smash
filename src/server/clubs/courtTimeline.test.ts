import { describe, expect, it } from "vitest";
import { computeMatchTimings, type TimingMatch } from "./courtTimeline";

const MIN = 60_000;
/** 18:00 UTC on some day: the session start. */
const S = Date.UTC(2026, 10, 4, 18, 0);
const at = (minutes: number) => S + minutes * MIN;

const match = (
  id: string,
  playOrder: number,
  overrides: Partial<TimingMatch> = {},
): TimingMatch => ({
  id,
  courtId: "c1",
  playOrder,
  decided: false,
  recordedAtMs: null,
  assignedAtMs: null,
  windowStartMs: S,
  slotMs: 20 * MIN,
  ...overrides,
});

const statusAt = (matches: TimingMatch[], minutes: number) =>
  Object.fromEntries(
    [...computeMatchTimings(matches, at(minutes)).entries()].map(([id, t]) => [id, t.status]),
  );

describe("computeMatchTimings: the court runs on time, not on scores", () => {
  const queue = [match("a", 0), match("b", 1), match("c", 2)];

  it("runs the first match from the session start and queues the rest", () => {
    expect(statusAt(queue, 10)).toEqual({ a: "running", b: "upcoming", c: "upcoming" });
    const timings = computeMatchTimings(queue, at(10));
    expect(timings.get("b")).toMatchObject({ startMs: at(20), endMs: at(40) });
  });

  it("calls a match overdue once its time is up, and puts the next one on court", () => {
    expect(statusAt(queue, 25)).toEqual({ a: "overdue", b: "running", c: "upcoming" });
    expect(statusAt(queue, 45)).toEqual({ a: "overdue", b: "overdue", c: "running" });
  });

  it("is overdue exactly when the allotted time ends", () => {
    expect(statusAt(queue, 19).a).toBe("running");
    expect(statusAt(queue, 20).a).toBe("overdue");
  });

  it("doesn't wait for a score: an unscored match never holds the court", () => {
    // Still no score an hour in; the court has moved on all the same.
    expect(statusAt(queue, 61)).toEqual({ a: "overdue", b: "overdue", c: "overdue" });
  });

  it("pulls the next match forward when a score comes in early", () => {
    const early = [match("a", 0, { decided: true, recordedAtMs: at(12) }), match("b", 1), match("c", 2)];
    const timings = computeMatchTimings(early, at(15));
    expect(timings.get("a")).toMatchObject({ status: "done", endMs: at(12) });
    expect(timings.get("b")).toMatchObject({ status: "running", startMs: at(12), endMs: at(32) });
    expect(timings.get("c")?.startMs).toBe(at(32));
  });

  it("doesn't push anything back when a score is entered late", () => {
    const late = [match("a", 0, { decided: true, recordedAtMs: at(35) }), match("b", 1), match("c", 2)];
    const timings = computeMatchTimings(late, at(36));
    expect(timings.get("a")).toMatchObject({ status: "done", endMs: at(20) });
    expect(timings.get("b")).toMatchObject({ status: "running", startMs: at(20) });
  });

  it("counts from when a match was put on the court, if that was after the session began", () => {
    const assignedLate = [match("a", 0, { assignedAtMs: at(30) })];
    expect(statusAt(assignedLate, 25)).toEqual({ a: "upcoming" });
    expect(statusAt(assignedLate, 40)).toEqual({ a: "running" });
    expect(statusAt(assignedLate, 55)).toEqual({ a: "overdue" });
  });

  it("starts from the session start when it was put on the court before then", () => {
    const early = [match("a", 0, { assignedAtMs: at(-120) })];
    expect(computeMatchTimings(early, at(5)).get("a")?.startMs).toBe(at(0));
  });

  it("runs each court on its own", () => {
    const two = [match("a", 0), match("x", 1, { courtId: "c2" }), match("y", 2, { courtId: "c2" })];
    expect(statusAt(two, 25)).toEqual({ a: "overdue", x: "overdue", y: "running" });
  });

  it("leaves matches alone when their tournament has no session under way", () => {
    const untimed = [match("a", 0, { windowStartMs: null }), match("b", 1)];
    const timings = computeMatchTimings(untimed, at(25));
    expect(timings.has("a")).toBe(false);
    // The untimed match takes no time from the court's chain.
    expect(timings.get("b")).toMatchObject({ status: "overdue", startMs: at(0) });
  });

  it("ignores a score from before this session", () => {
    const old = [match("old", 0, { decided: true, recordedAtMs: at(-600) }), match("a", 1)];
    const timings = computeMatchTimings(old, at(5));
    expect(timings.has("old")).toBe(false);
    expect(timings.get("a")).toMatchObject({ status: "running", startMs: at(0) });
  });

  it("counts a match scored before the queue reached it as taking no time", () => {
    // b was scored at 5 minutes, before its own turn: it ends no earlier than it starts.
    const scoredAhead = [
      match("a", 0),
      match("b", 1, { decided: true, recordedAtMs: at(5) }),
      match("c", 2),
    ];
    const timings = computeMatchTimings(scoredAhead, at(10));
    expect(timings.get("b")).toMatchObject({ status: "done", startMs: at(20), endMs: at(20) });
    expect(timings.get("c")?.startMs).toBe(at(20));
  });

  it("doesn't time a match that would start after its session ends", () => {
    const long = [
      match("a", 0, { windowEndMs: at(30) }),
      match("b", 1, { windowEndMs: at(30) }),
      match("c", 2, { windowEndMs: at(30) }),
    ];
    const timings = computeMatchTimings(long, at(5));
    expect([...timings.keys()]).toEqual(["a", "b"]); // c would start at 40, after the 30-minute session
  });
});
