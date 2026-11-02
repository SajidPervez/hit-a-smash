import { describe, expect, it } from "vitest";
import {
  computeMatchHolds,
  describeHold,
  shortHold,
  type HoldMatchInput,
} from "./matchHolds";

const courts = [
  { id: "c1", label: "Court 1" },
  { id: "c2", label: "Court 2" },
];
const player = (id: string) => ({ membershipId: id, name: id.toUpperCase() });
const match = (
  id: string,
  playOrder: number,
  players: string[],
  overrides: Partial<HoldMatchInput> = {},
): HoldMatchInput => ({
  id,
  playOrder,
  courtId: null,
  underway: false,
  players: players.map(player),
  ...overrides,
});

describe("computeMatchHolds", () => {
  it("holds nothing when no player is in two matches", () => {
    const holds = computeMatchHolds(
      [
        match("a", 0, ["p1", "p2"], { courtId: "c1" }),
        match("b", 1, ["p3", "p4"], { courtId: "c2" }),
      ],
      courts,
    );
    expect(holds.size).toBe(0);
  });

  it("holds a player's other match while one of theirs is on court now", () => {
    const holds = computeMatchHolds(
      [
        match("now", 0, ["p1", "p2"], { courtId: "c1" }),
        match("later", 1, ["p1", "p3"]),
      ],
      courts,
    );
    expect(holds.has("now")).toBe(false);
    expect(holds.get("later")).toEqual({
      byMatchId: "now",
      playerName: "P1",
      courtLabel: "Court 1",
      underway: false,
    });
  });

  it("holds a match while the player's other match is underway, even off court", () => {
    const holds = computeMatchHolds(
      [
        match("started", 0, ["p1", "p2"], { underway: true }),
        match("next", 1, ["p1", "p3"], { courtId: "c2" }),
      ],
      courts,
    );
    expect(holds.get("next")).toMatchObject({
      byMatchId: "started",
      underway: true,
      courtLabel: null,
    });
    expect(holds.has("started")).toBe(false);
  });

  it("never holds a match that has already started, so it can always be finished", () => {
    const holds = computeMatchHolds(
      [
        match("a", 0, ["p1", "p2"], { underway: true }),
        match("b", 1, ["p1", "p3"], { underway: true }),
      ],
      courts,
    );
    expect(holds.size).toBe(0);
  });

  it("holds the later of two matches on court now that share a player", () => {
    const holds = computeMatchHolds(
      [
        match("early", 0, ["p1", "p2"], { courtId: "c1" }),
        match("late", 1, ["p1", "p3"], { courtId: "c2" }),
      ],
      courts,
    );
    expect(holds.has("early")).toBe(false);
    expect(holds.get("late")?.byMatchId).toBe("early");
  });

  it("does not hold a match for another match that is only queued, not on court now", () => {
    const holds = computeMatchHolds(
      [
        match("front", 0, ["p9", "p8"], { courtId: "c1" }),
        match("queued", 1, ["p1", "p2"], { courtId: "c1" }),
        match("other", 2, ["p1", "p3"]),
      ],
      courts,
    );
    expect(holds.size).toBe(0);
  });

  it("releases the hold once the other match is gone (decided)", () => {
    const both = computeMatchHolds(
      [match("a", 0, ["p1"], { courtId: "c1" }), match("b", 1, ["p1"])],
      courts,
    );
    expect(both.has("b")).toBe(true);
    const aDecided = computeMatchHolds([match("b", 1, ["p1"])], courts);
    expect(aDecided.size).toBe(0);
  });

  it("names the strongest holder: an underway match before one that is only on court", () => {
    const holds = computeMatchHolds(
      [
        match("onCourt", 0, ["p1", "p2"], { courtId: "c1" }),
        match("started", 1, ["p1", "p3"], { underway: true }),
        match("target", 2, ["p1", "p4"]),
      ],
      courts,
    );
    expect(holds.get("target")?.byMatchId).toBe("started");
  });

  it("holds through any shared player, in a doubles match", () => {
    const holds = computeMatchHolds(
      [
        match("now", 0, ["p1", "p2", "p3", "p4"], { courtId: "c1" }),
        match("later", 1, ["p5", "p6", "p4", "p7"]),
      ],
      courts,
    );
    expect(holds.get("later")?.playerName).toBe("P4");
  });
});

describe("computeMatchHolds: matches whose time ran out", () => {
  it("holds a player's other match until the overdue one has its score in", () => {
    const holds = computeMatchHolds(
      [
        match("overdue", 0, ["p1", "p2"], { courtId: "c1", overdue: true }),
        match("next", 1, ["p1", "p3"], { courtId: "c2" }),
      ],
      courts,
    );
    expect(holds.has("overdue")).toBe(false);
    expect(holds.get("next")).toMatchObject({
      byMatchId: "overdue",
      playerName: "P1",
      courtLabel: "Court 1",
      underway: false,
    });
  });

  it("puts the next match on court now when the front one is overdue", () => {
    // `now` is the first match on Court 1 whose time hasn't run out, so it ties
    // with the other court's front match, and the later in play order is held.
    const holds = computeMatchHolds(
      [
        match("overdue", 0, ["p8", "p9"], { courtId: "c1", overdue: true }),
        match("front2", 1, ["p1", "p2"], { courtId: "c2" }),
        match("now", 2, ["p1", "p3"], { courtId: "c1" }),
      ],
      courts,
    );
    expect(holds.has("front2")).toBe(false);
    expect(holds.get("now")?.byMatchId).toBe("front2");
  });

  it("doesn't hold one overdue match for another", () => {
    const holds = computeMatchHolds(
      [
        match("a", 0, ["p1", "p2"], { courtId: "c1", overdue: true }),
        match("b", 1, ["p1", "p3"], { courtId: "c2", overdue: true }),
      ],
      courts,
    );
    expect(holds.size).toBe(0);
  });

  it("lets a started match carry on even while another of the player's is overdue", () => {
    const holds = computeMatchHolds(
      [
        match("overdue", 0, ["p1", "p2"], { courtId: "c1", overdue: true }),
        match("started", 1, ["p1", "p3"], { underway: true }),
      ],
      courts,
    );
    expect(holds.has("started")).toBe(false);
  });
});

describe("describeHold", () => {
  it("says who and where", () => {
    expect(
      describeHold({ byMatchId: "x", playerName: "Gray", courtLabel: "Court 1", underway: false }),
    ).toBe("Gray's other match (Court 1) hasn't been scored yet.");
    expect(
      describeHold({ byMatchId: "x", playerName: "Gray", courtLabel: null, underway: true }),
    ).toBe("Gray's other match has a game recorded but isn't finished.");
  });
});

describe("shortHold", () => {
  const base = { byMatchId: "x", underway: false };

  it("says what to do first, in a few words", () => {
    expect(shortHold({ ...base, playerName: "Imran Arshad", courtLabel: "Court 2" })).toBe(
      "Score Imran's Court 2 match first",
    );
  });

  it("asks for the match to be finished when a game is already recorded", () => {
    expect(
      shortHold({ ...base, underway: true, playerName: "Gray Whitfield", courtLabel: "Court 1" }),
    ).toBe("Finish Gray's Court 1 match first");
  });

  it("falls back to 'other' when the match has no court", () => {
    expect(shortHold({ ...base, playerName: "Gray Whitfield", courtLabel: null })).toBe(
      "Score Gray's other match first",
    );
  });

  it("uses the first name even when the stored name has stray spaces", () => {
    expect(shortHold({ ...base, playerName: "  Misbah Sabir ", courtLabel: "Court 3" })).toBe(
      "Score Misbah's Court 3 match first",
    );
  });

  it("has no stray space before the apostrophe from a name with trailing space", () => {
    expect(shortHold({ ...base, playerName: "Misbah ", courtLabel: null })).toBe(
      "Score Misbah's other match first",
    );
  });
});
