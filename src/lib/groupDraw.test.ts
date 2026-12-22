import { describe, expect, it } from "vitest";
import type { Entry } from "./bracketDraw";
import {
  assignGroups,
  buildGroupKnockout,
  buildGroupStage,
  groupCountError,
  maxGroups,
  suggestGroupCount,
} from "./groupDraw";

const names = (n: number): Entry[] =>
  Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, skill: null }));

describe("group sizing", () => {
  it("allows up to 8 groups with at least 3 in each", () => {
    expect(maxGroups(5)).toBe(1);
    expect(maxGroups(6)).toBe(2);
    expect(maxGroups(17)).toBe(5);
    expect(maxGroups(64)).toBe(8);
  });

  it("suggests about four per group, and nothing below six entries", () => {
    expect(suggestGroupCount(5)).toBeNull();
    expect(suggestGroupCount(6)).toBe(2);
    expect(suggestGroupCount(16)).toBe(4);
    expect(suggestGroupCount(64)).toBe(8);
  });

  it("explains why a group count does not fit", () => {
    expect(groupCountError(5, 2)).toMatch(/at least 6/);
    expect(groupCountError(10, 4)).toMatch(/2 to 3 groups/);
    expect(groupCountError(12, 4)).toBeNull();
  });
});

describe("assignGroups", () => {
  it("deals in a snake and keeps sizes within one", () => {
    const groups = assignGroups(names(10), 3);
    expect(groups.map((g) => g.map((m) => m.seed))).toEqual([
      [1, 6, 7],
      [2, 5, 8],
      [3, 4, 9, 10],
    ]);
    const sizes = groups.map((g) => g.length);
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });
});

describe("buildGroupStage", () => {
  it("gives every pair in a group exactly one match", () => {
    const plan = buildGroupStage(names(10), 2);
    expect(plan.map((g) => g.name)).toEqual(["Group A", "Group B"]);
    for (const group of plan) {
      const seen = new Set<string>();
      for (const round of group.rounds) {
        for (const p of round.pairings) {
          if (p.b === null) continue;
          seen.add([p.a.seed, p.b.seed].sort().join("-"));
        }
      }
      const n = group.members.length;
      expect(seen.size).toBe((n * (n - 1)) / 2);
    }
  });
});

describe("buildGroupKnockout", () => {
  const firstRoundNames = (count: number, advance: number) =>
    buildGroupKnockout(count, advance).rounds[0].matches.map((m) =>
      m.slots.map((s) => (s.kind === "player" ? s.name : "bye")),
    );

  it("two groups, top two: A winner v B runner-up, B winner v A runner-up", () => {
    expect(firstRoundNames(2, 2)).toEqual([
      ["Winner Group A", "Runner-up Group B"],
      ["Winner Group B", "Runner-up Group A"],
    ]);
  });

  it("two groups, top one: a straight final", () => {
    const b = buildGroupKnockout(2, 1);
    expect(b.rounds.map((r) => r.label)).toEqual(["Final"]);
  });

  it("never pairs two entries from the same group in the first round", () => {
    for (let g = 2; g <= 8; g++) {
      for (const a of [1, 2]) {
        for (const m of buildGroupKnockout(g, a).rounds[0].matches) {
          const letters = m.slots
            .filter((s) => s.kind === "player")
            .map((s) => (s.kind === "player" ? s.name.slice(-1) : ""));
          if (letters.length === 2) expect(letters[0]).not.toBe(letters[1]);
        }
      }
    }
  });

  it("includes every group's winner and runner-up exactly once", () => {
    // 5 groups, top two: 10 entries in a 16-draw. Byes put the top seeds into
    // round 2, so collect names from the whole bracket.
    const all = buildGroupKnockout(5, 2).rounds.flatMap((r) =>
      r.matches.flatMap((m) => m.slots),
    );
    const byeMatches = buildGroupKnockout(5, 2).rounds[0].matches.filter((m) =>
      m.slots.some((s) => s.kind === "bye"),
    );
    const names = new Set(
      all.flatMap((s) => (s.kind === "player" ? [s.name] : [])),
    );
    expect(names.size).toBe(10);
    // 16-draw with 10 entries: 6 byes.
    expect(byeMatches).toHaveLength(6);
  });
});
