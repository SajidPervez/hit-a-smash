import { describe, expect, it } from "vitest";
import type { StandingsRow } from "./groupStandings";
import {
  computeOverallStandings,
  type KnockoutMatchResult,
} from "./overallStandings";

function groupRow(entrantId: string, rank: number, wins: number, losses: number): StandingsRow {
  return {
    entrantId,
    rank,
    wins,
    losses,
    pointRatio: 1,
    pointsWon: wins * 21,
    pointsLost: losses * 21,
    resolvedBy: "wins",
  };
}

// Six entrants A-F in group order; the top four go through.
const group = [
  groupRow("A", 1, 5, 0),
  groupRow("B", 2, 4, 1),
  groupRow("C", 3, 3, 2),
  groupRow("D", 4, 2, 3),
  groupRow("E", 5, 1, 4),
  groupRow("F", 6, 0, 5),
];

function tie(
  round: number,
  a: string,
  b: string | null,
  winnerId: string | null,
  games: Array<{ scoreA: number; scoreB: number }> = [],
): KnockoutMatchResult {
  return { round, entrantAId: a, entrantBId: b, winnerId, games };
}

describe("computeOverallStandings", () => {
  it("is just the group standings, unlabelled, before any knockout match exists", () => {
    const rows = computeOverallStandings({ groupStandings: group, knockoutMatches: [] });
    expect(rows.map((r) => r.entrantId)).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(rows.every((r) => r.placement === null)).toBe(true);
  });

  it("keeps qualifiers above non-qualifiers and marks them as still in the knockout", () => {
    const rows = computeOverallStandings({
      groupStandings: group,
      knockoutMatches: [tie(1, "A", "D", null), tie(1, "B", "C", null)],
    });
    expect(rows.map((r) => r.entrantId)).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(rows.slice(0, 4).every((r) => r.placement === "In knockout")).toBe(true);
    expect(rows[4].placement).toBeNull();
  });

  it("adds knockout wins, losses and points to the group record", () => {
    const rows = computeOverallStandings({
      groupStandings: group,
      knockoutMatches: [
        tie(1, "A", "D", "D", [
          { scoreA: 15, scoreB: 21 },
          { scoreA: 18, scoreB: 21 },
        ]),
        tie(1, "B", "C", null),
      ],
    });
    const a = rows.find((r) => r.entrantId === "A")!;
    const d = rows.find((r) => r.entrantId === "D")!;
    expect(a).toMatchObject({ wins: 5, losses: 1, pointsWon: 105 + 33, pointsLost: 0 + 42 });
    expect(d).toMatchObject({ wins: 3, losses: 3, pointsWon: 42 + 42, pointsLost: 63 + 33 });
  });

  it("places a decided bracket champion, runner-up, then semi-final losers by group rank", () => {
    const rows = computeOverallStandings({
      groupStandings: group,
      knockoutMatches: [
        // Semi-finals: D upsets A, C beats B.
        tie(1, "A", "D", "D"),
        tie(1, "B", "C", "C"),
        // Final: D beats C.
        tie(2, "D", "C", "D"),
      ],
    });
    expect(rows.map((r) => [r.entrantId, r.rank, r.placement])).toEqual([
      ["D", 1, "Champion"],
      ["C", 2, "Runner-up"],
      ["A", 3, "Semi-finalist"],
      ["B", 4, "Semi-finalist"],
      ["E", 5, null],
      ["F", 6, null],
    ]);
  });

  it("ranks an entrant who is still alive above ones already knocked out", () => {
    const rows = computeOverallStandings({
      groupStandings: group,
      knockoutMatches: [
        tie(1, "A", "D", "D"),
        tie(1, "B", "C", "B"),
        tie(2, "D", "B", null),
      ],
    });
    expect(rows.slice(0, 4).map((r) => [r.entrantId, r.placement])).toEqual([
      ["B", "In knockout"],
      ["D", "In knockout"],
      ["A", "Semi-finalist"],
      ["C", "Semi-finalist"],
    ]);
  });

  it("does not count a bye as a win", () => {
    const rows = computeOverallStandings({
      groupStandings: group,
      knockoutMatches: [tie(1, "A", null, "A"), tie(1, "B", "C", null)],
    });
    expect(rows.find((r) => r.entrantId === "A")).toMatchObject({ wins: 5, losses: 0 });
  });
});
