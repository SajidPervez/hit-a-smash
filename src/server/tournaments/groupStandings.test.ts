import { describe, it, expect } from "vitest";
import { computeGroupStandings, type GroupMatchResult } from "./groupStandings";

function win(
  winnerId: string,
  loserId: string,
  games: Array<{ scoreA: number; scoreB: number }>,
): GroupMatchResult {
  return { entrantAId: winnerId, entrantBId: loserId, winnerId, games };
}

describe("computeGroupStandings", () => {
  it("ranks purely by match wins when there's no tie", () => {
    // A beats everyone (3 wins), B beats C and D (2), C beats D (1), D beats no one (0).
    const results: GroupMatchResult[] = [
      win("A", "B", [{ scoreA: 21, scoreB: 10 }]),
      win("A", "C", [{ scoreA: 21, scoreB: 10 }]),
      win("A", "D", [{ scoreA: 21, scoreB: 10 }]),
      win("B", "C", [{ scoreA: 21, scoreB: 10 }]),
      win("B", "D", [{ scoreA: 21, scoreB: 10 }]),
      win("C", "D", [{ scoreA: 21, scoreB: 10 }]),
    ];

    const { standings } = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B", "C", "D"],
      results,
    });

    expect(standings.map((s) => s.entrantId)).toEqual(["A", "B", "C", "D"]);
    standings.forEach((s) => expect(s.resolvedBy).toBe("wins"));
  });

  it("resolves a clean 2-way tie by head-to-head, even when it means overriding a worse point ratio", () => {
    // A's only match is beating B narrowly (21-19) -> 1 win, point ratio ~1.105.
    // B's other match is crushing C (21-1) -> 1 win overall, but a much
    // better point ratio (~1.818) than A. Wins are tied at 1 each (C has 0
    // wins, its own separate group) -- head-to-head must still put A above
    // B, despite B's better point ratio.
    const results: GroupMatchResult[] = [
      win("A", "B", [{ scoreA: 21, scoreB: 19 }]),
      win("B", "C", [{ scoreA: 21, scoreB: 1 }]),
    ];

    const { standings } = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B", "C"],
      results,
    });

    const a = standings.find((s) => s.entrantId === "A")!;
    const b = standings.find((s) => s.entrantId === "B")!;
    expect(a.wins).toBe(1);
    expect(b.wins).toBe(1);
    expect(b.pointRatio).toBeGreaterThan(a.pointRatio);
    expect(a.resolvedBy).toBe("head-to-head");
    expect(b.resolvedBy).toBe("head-to-head");
    expect(a.rank).toBeLessThan(b.rank); // A beat B head-to-head, despite the worse ratio
  });

  it("skips head-to-head for a 3-way circular tie and uses point ratio across the whole group instead", () => {
    // A beat B, B beat C, C beat A -- each has 1 win, 1 loss vs each other.
    // Each also beats D once (D: 0 wins, 3 losses, its own separate group),
    // keeping A/B/C tied at 2 wins each, with a very different point ratio
    // from how convincingly each of them beat D.
    const results: GroupMatchResult[] = [
      win("A", "B", [{ scoreA: 21, scoreB: 15 }]),
      win("B", "C", [{ scoreA: 21, scoreB: 15 }]),
      win("C", "A", [{ scoreA: 21, scoreB: 15 }]),
      win("A", "D", [{ scoreA: 21, scoreB: 1 }]), // A: huge point ratio boost
      win("B", "D", [{ scoreA: 21, scoreB: 5 }]), // B: moderate boost
      win("C", "D", [{ scoreA: 21, scoreB: 20 }]), // C: barely wins, tiny boost
    ];

    const { standings } = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B", "C", "D"],
      results,
    });

    const tied = standings.filter((s) => ["A", "B", "C"].includes(s.entrantId));
    expect(tied).toHaveLength(3);
    tied.forEach((s) => {
      expect(s.wins).toBe(2);
      expect(s.resolvedBy).toBe("point-ratio");
    });
    // Ranked by point ratio: A (best) > B > C (worst among the three).
    expect(tied.map((s) => s.entrantId)).toEqual(
      [...tied].sort((x, y) => x.rank - y.rank).map((s) => s.entrantId),
    );
    const [a, b, c] = [...tied].sort((x, y) => x.rank - y.rank);
    expect(a.entrantId).toBe("A");
    expect(b.entrantId).toBe("B");
    expect(c.entrantId).toBe("C");
  });

  it("computes point ratio across all games of a match, and handles zero points lost without dividing by zero", () => {
    const results: GroupMatchResult[] = [
      win("A", "B", [
        { scoreA: 21, scoreB: 0 },
        { scoreA: 21, scoreB: 0 },
      ]),
    ];

    const { standings } = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B"],
      results,
    });

    const a = standings.find((s) => s.entrantId === "A")!;
    expect(a.pointRatio).toBe(42); // won 42, lost 0 -> ratio = points won itself
    expect(Number.isFinite(a.pointRatio)).toBe(true);
  });

  it("rounds point ratio to 4 decimal places", () => {
    const results: GroupMatchResult[] = [
      win("A", "B", [{ scoreA: 21, scoreB: 19 }]), // 21/19 = 1.10526315...
    ];

    const { standings } = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B"],
      results,
    });

    const a = standings.find((s) => s.entrantId === "A")!;
    expect(a.pointRatio).toBe(1.1053);
  });

  it("falls back to a deterministic coin toss when still exactly tied after point ratio", () => {
    // A and B never play each other; each beats a different opponent with
    // an identical scoreline, so wins and point ratio are both tied for
    // A/B and there's no head-to-head data to fall back on. (X and Y, the
    // two losers, end up in an equivalent tie with each other too.)
    const simple: GroupMatchResult[] = [
      win("A", "X", [{ scoreA: 21, scoreB: 10 }]),
      win("B", "Y", [{ scoreA: 21, scoreB: 10 }]),
    ];

    const first = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B", "X", "Y"],
      results: simple,
    });
    const second = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B", "X", "Y"],
      results: simple,
    });

    const a1 = first.standings.find((s) => s.entrantId === "A")!;
    const b1 = first.standings.find((s) => s.entrantId === "B")!;
    expect(a1.resolvedBy).toBe("coin-toss");
    expect(b1.resolvedBy).toBe("coin-toss");
    // Two independent ties: {A, B} (1 win each) and {X, Y} (0 wins each).
    expect(first.coinTossLog).toHaveLength(2);
    const abLog = first.coinTossLog.find(
      (l) => l.tiedEntrantIds.join(",") === ["A", "B"].sort().join(","),
    )!;
    expect(abLog).toBeDefined();

    // Deterministic: identical input twice -> identical resolved order.
    expect(first.standings.map((s) => s.entrantId)).toEqual(
      second.standings.map((s) => s.entrantId),
    );
    const abLog2 = second.coinTossLog.find(
      (l) => l.tiedEntrantIds.join(",") === ["A", "B"].sort().join(","),
    )!;
    expect(abLog.resolvedOrder).toEqual(abLog2.resolvedOrder);

    // Different tournamentId -> different (but still deterministic) seed —
    // that's the real reproducibility guarantee, not a specific order.
    const third = computeGroupStandings({
      tournamentId: "t2",
      entrantIds: ["A", "B", "X", "Y"],
      results: simple,
    });
    const abLog3 = third.coinTossLog.find(
      (l) => l.tiedEntrantIds.join(",") === ["A", "B"].sort().join(","),
    )!;
    expect(abLog3.seed).not.toBe(abLog.seed);
  });

  it("includes entrants with zero decided matches, ranked last", () => {
    const results: GroupMatchResult[] = [
      win("A", "B", [{ scoreA: 21, scoreB: 10 }]),
    ];

    const { standings } = computeGroupStandings({
      tournamentId: "t1",
      entrantIds: ["A", "B", "C"],
      results,
    });

    const c = standings.find((s) => s.entrantId === "C")!;
    expect(c.wins).toBe(0);
    expect(c.losses).toBe(0);
    expect(c.rank).toBe(3);
  });
});
