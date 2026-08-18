import { describe, it, expect } from "vitest";
import { generateRoundRobinSchedule } from "./roundRobinSchedule";

function allPairsKey(a: string, b: string) {
  return [a, b].sort().join("|");
}

describe("generateRoundRobinSchedule", () => {
  it("produces N-1 rounds of N/2 pairings for an even entrant count, every pair exactly once", () => {
    const entrants = ["A", "B", "C", "D"];
    const rounds = generateRoundRobinSchedule(entrants);

    expect(rounds).toHaveLength(3);
    rounds.forEach((r) => expect(r.pairings).toHaveLength(2));

    const seen = new Set<string>();
    for (const round of rounds) {
      const playedThisRound = new Set<string>();
      for (const p of round.pairings) {
        expect(p.entrantBId).not.toBeNull();
        expect(playedThisRound.has(p.entrantAId)).toBe(false);
        expect(playedThisRound.has(p.entrantBId!)).toBe(false);
        playedThisRound.add(p.entrantAId);
        playedThisRound.add(p.entrantBId!);

        const key = allPairsKey(p.entrantAId, p.entrantBId!);
        expect(seen.has(key)).toBe(false);
        seen.add(key);
      }
    }

    const expectedPairs = new Set<string>();
    for (let i = 0; i < entrants.length; i++) {
      for (let j = i + 1; j < entrants.length; j++) {
        expectedPairs.add(allPairsKey(entrants[i], entrants[j]));
      }
    }
    expect(seen).toEqual(expectedPairs);
  });

  it("scales cleanly to a larger even count (8 entrants -> 7 rounds x 4 matches = 28 total)", () => {
    const entrants = Array.from({ length: 8 }, (_, i) => `E${i}`);
    const rounds = generateRoundRobinSchedule(entrants);

    expect(rounds).toHaveLength(7);
    const totalMatches = rounds.reduce((sum, r) => sum + r.pairings.length, 0);
    expect(totalMatches).toBe(28);
  });

  it("adds a Rest round for an odd entrant count, rotating who sits out, every real pair exactly once", () => {
    const entrants = ["A", "B", "C", "D", "E"];
    const rounds = generateRoundRobinSchedule(entrants);

    expect(rounds).toHaveLength(5);

    const restedBy = new Map<string, number>();
    const seen = new Set<string>();
    for (const round of rounds) {
      const resting = round.pairings.filter((p) => p.entrantBId === null);
      expect(resting).toHaveLength(1);
      restedBy.set(resting[0].entrantAId, (restedBy.get(resting[0].entrantAId) ?? 0) + 1);

      for (const p of round.pairings) {
        if (p.entrantBId === null) continue;
        seen.add(allPairsKey(p.entrantAId, p.entrantBId));
      }
    }

    // Every entrant rests exactly once across 5 rounds.
    for (const id of entrants) {
      expect(restedBy.get(id)).toBe(1);
    }

    const expectedPairs = new Set<string>();
    for (let i = 0; i < entrants.length; i++) {
      for (let j = i + 1; j < entrants.length; j++) {
        expectedPairs.add(allPairsKey(entrants[i], entrants[j]));
      }
    }
    expect(seen).toEqual(expectedPairs);
  });

  it("returns no rounds for fewer than 2 entrants", () => {
    expect(generateRoundRobinSchedule([])).toEqual([]);
    expect(generateRoundRobinSchedule(["A"])).toEqual([]);
  });
});
