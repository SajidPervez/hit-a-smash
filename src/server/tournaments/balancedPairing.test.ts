import { describe, expect, it } from "vitest";
import { computeSkillScores } from "./skillScore";
import { summarizeBalance, teamStrength } from "@/lib/pairingBalance";
import { resolvePairingConfig } from "./pairingConfig";
import {
  balanceCost,
  chooseReserve,
  findBestPairings,
  findBestTrioPairings,
  pairKey,
  pairingCost,
  pickReshuffleCandidate,
  type PairingPlayer,
} from "./balancedPairing";

function players(skills: number[], confidence = 1): PairingPlayer[] {
  return skills.map((skill, i) => ({ id: `p${i}`, skill, confidence }));
}

const strengthsOf = (teams: string[][], ps: PairingPlayer[]) =>
  teams.map((team) =>
    teamStrength(team.map((id) => ps.find((p) => p.id === id)!.skill)),
  );

describe("findBestPairings", () => {
  it("puts every player in exactly one team", () => {
    const ps = players([5, 4, 4, 3, 3, 2, 2, 1, 5, 3]);
    const { best } = findBestPairings({ players: ps, teamSize: 2, seed: 1 });
    const ids = best.teams.flat().sort();
    expect(ids).toEqual(ps.map((p) => p.id).sort());
    expect(best.teams.every((t) => t.length === 2)).toBe(true);
  });

  it("balances [5,5,4,4,2,2,1,1] without 5+5 or 1+1 teams and a spread within 1.0", () => {
    const ps = players([5, 5, 4, 4, 2, 2, 1, 1]);
    const { best } = findBestPairings({ players: ps, teamSize: 2, seed: 7 });
    const skillOf = (id: string) => ps.find((p) => p.id === id)!.skill;
    for (const team of best.teams) {
      const skills = team.map(skillOf);
      expect(skills).not.toEqual([5, 5]);
      expect(skills).not.toEqual([1, 1]);
    }
    expect(summarizeBalance(strengthsOf(best.teams, ps)).spread).toBeLessThanOrEqual(1.0);
  });

  it("still balances [5,5,4,4,2,2,1,1] when skills come from the real blend (self-ratings only)", () => {
    const ratings = [5, 5, 4, 4, 2, 2, 1, 1];
    const inputs = ratings.map((r, i) => ({ id: `p${i}`, selfRating: r, peerRatings: [] }));
    const scores = computeSkillScores(inputs);
    const ps = inputs.map((p) => ({
      id: p.id,
      skill: scores.get(p.id)!.skill,
      confidence: 1,
    }));
    const { best } = findBestPairings({ players: ps, teamSize: 2, seed: 1 });
    const raw = (id: string) => ratings[Number(id.slice(1))];
    for (const team of best.teams) {
      const r = team.map(raw).sort();
      expect(r).not.toEqual([5, 5]);
      expect(r).not.toEqual([1, 1]);
    }
    expect(summarizeBalance(strengthsOf(best.teams, ps)).spread).toBeLessThanOrEqual(1.0);
  });

  it("is deterministic for the same input and seed", () => {
    const ps = players([5, 4, 4, 3, 3, 3, 2, 2, 1, 1, 4, 2]);
    const a = findBestPairings({ players: ps, teamSize: 2, seed: 42 });
    const b = findBestPairings({ players: ps, teamSize: 2, seed: 42 });
    expect(b.best.key).toBe(a.best.key);
    expect(b.pool.map((p) => p.key)).toEqual(a.pool.map((p) => p.key));
  });

  it("keeps locked pairs together", () => {
    const ps = players([5, 5, 4, 4, 2, 2, 1, 1]);
    const { best, pool } = findBestPairings({
      players: ps,
      teamSize: 2,
      lockedTeams: [["p0", "p1"]],
      seed: 3,
    });
    for (const pairing of [best, ...pool]) {
      expect(pairing.teams.some((t) => t.includes("p0") && t.includes("p1"))).toBe(true);
    }
  });

  it("avoids repeat partnerships when the balance is otherwise equal", () => {
    const ps = players([3, 3, 3, 3, 3, 3, 3, 3]);
    const history = new Map([
      [pairKey("p0", "p1"), 3],
      [pairKey("p2", "p3"), 3],
      [pairKey("p4", "p5"), 3],
      [pairKey("p6", "p7"), 3],
    ]);
    const repeats = (teams: string[][], h: ReadonlyMap<string, number>) =>
      teams.reduce((n, [a, b]) => n + (h.get(pairKey(a, b)) ?? 0), 0);
    const without = findBestPairings({ players: ps, teamSize: 2, seed: 5 });
    const withHistory = findBestPairings({ players: ps, teamSize: 2, seed: 5, history });
    expect(repeats(withHistory.best.teams, history)).toBe(0);
    expect(repeats(withHistory.best.teams, history)).toBeLessThanOrEqual(
      repeats(without.best.teams, history),
    );
  });

  it("generalises to teams of three", () => {
    const ps = players([5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1]);
    const { best } = findBestPairings({ players: ps, teamSize: 3, seed: 2 });
    expect(best.teams).toHaveLength(4);
    expect(best.teams.every((t) => t.length === 3)).toBe(true);
  });

  it("pairs 40 players in under 1 s", () => {
    const skills = Array.from({ length: 40 }, (_, i) => 1 + (i % 5));
    const ps = players(skills, 0.5);
    const start = performance.now();
    findBestPairings({ players: ps, teamSize: 2, seed: 9 });
    // ~140 ms locally, 419 ms on a shared GitHub runner. The budget only has to catch an
    // algorithmic blowup, not enforce a tight wall-clock number.
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("pairingCost", () => {
  it("prefers balanced teams, fewer repeats and smaller gaps", () => {
    const ps = players([5, 5, 1, 1]);
    const byId = new Map(ps.map((p) => [p.id, p]));
    const config = { LAMBDA_GAP: 0.5, LAMBDA_REPEAT: 1, LAMBDA_UNCERT: 0.5, UNCERT_CONFIDENCE: 0.3, STRENGTH_WEIGHT_MIN: 0.6 } as never;
    const ctx = { byId, history: new Map(), config };
    expect(pairingCost([["p0", "p2"], ["p1", "p3"]], ctx)).toBeLessThan(
      pairingCost([["p0", "p1"], ["p2", "p3"]], ctx),
    );
  });
});

describe("reshuffle candidate selection", () => {
  it("returns a different pairing within tolerance for 12+ varied players", () => {
    const ps = players([5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1, 1, 4]);
    const { best, pool } = findBestPairings({ players: ps, teamSize: 2, seed: 11 });
    const next = pickReshuffleCandidate({
      pool,
      current: best.teams,
      shownKeys: new Set([best.key]),
    });
    expect(next).not.toBeNull();
    expect(next!.key).not.toBe(best.key);
    const tolerance = Math.max(0.05, 0.1 * best.cost);
    expect(next!.cost).toBeLessThanOrEqual(best.cost + tolerance + 1e-9);
  });

  it("prefers the candidate sharing the fewest pairs with the current one", () => {
    const ps = players([3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
    const { best, pool } = findBestPairings({ players: ps, teamSize: 2, seed: 4 });
    const next = pickReshuffleCandidate({ pool, current: best.teams, shownKeys: new Set() })!;
    const shared = (a: string[][], b: string[][]) => {
      const keys = new Set(a.map(([x, y]) => pairKey(x, y)));
      return b.filter(([x, y]) => keys.has(pairKey(x, y))).length;
    };
    const others = pool.filter((p) => p.key !== best.key);
    expect(shared(best.teams, next.teams)).toBe(
      Math.min(...others.map((p) => shared(best.teams, p.teams))),
    );
  });

  it("returns null when nothing else is equally balanced (4 players, distinct skills)", () => {
    const ps = players([5, 4, 2, 1]);
    const { best, pool } = findBestPairings({ players: ps, teamSize: 2, seed: 1 });
    expect(
      pickReshuffleCandidate({ pool, current: best.teams, shownKeys: new Set([best.key]) }),
    ).toBeNull();
  });

  it("scales tolerance with the balance cost, not the constant low-confidence penalty", () => {
    // Nobody has peer ratings (confidence 0), so every pairing carries the
    // same big uncertainty penalty. That must not widen "equally balanced".
    const config = resolvePairingConfig();
    const splits = [
      [["p0", "p1"], ["p2", "p3"]],
      [["p0", "p2"], ["p1", "p3"]],
      [["p0", "p3"], ["p1", "p2"]],
    ];
    let tightened = 0;
    for (const skills of [[4, 3.4, 3, 2], [4.5, 3.6, 3, 2.2], [4, 3.5, 3, 1.5], [5, 3.8, 3.2, 2.4], [3.5, 3.3, 3.1, 2.2]]) {
      const ps = players(skills, 0);
      const ctx = { byId: new Map(ps.map((p) => [p.id, p])), history: new Map(), config };
      const ranked = splits
        .map((teams) => ({ teams, cost: pairingCost(teams, ctx), balance: balanceCost(teams, ctx) }))
        .sort((a, b) => a.cost - b.cost);
      const best = ranked[0];
      const oldTolerance = Math.max(0.05, 0.1 * best.cost);
      const newTolerance = Math.max(0.05, 0.1 * best.balance);
      const wasAdmitted = ranked.slice(1).filter((r) => r.cost - best.cost <= oldTolerance);
      const nowAdmitted = ranked.slice(1).filter((r) => r.cost - best.cost <= newTolerance);
      if (nowAdmitted.length < wasAdmitted.length) tightened++;

      const { best: found, pool } = findBestPairings({ players: ps, teamSize: 2, seed: 1 });
      const picked = pickReshuffleCandidate({
        pool,
        current: found.teams,
        shownKeys: new Set([found.key]),
      });
      if (picked) expect(picked.cost - found.cost).toBeLessThanOrEqual(newTolerance + 1e-9);
    }
    // The old whole-cost rule really did admit worse pairings in this setup.
    expect(tightened).toBeGreaterThan(0);
  });

  it("gives genuinely different pairings on a tight-skill roster, not near-identical variants", () => {
    // 16 players whose skills sit in a narrow band (the shape of a real club
    // roster that kept returning the same top pairs): hundreds of thousands of
    // pairings are about equally good.
    const ps = players(
      [4.37, 2.33, 4.21, 3.04, 4.15, 3.22, 4.06, 3.26, 4.02, 3.31, 3.81, 3.44, 3.91, 3.54, 3.58, 3.56],
      0.7,
    );
    const config = resolvePairingConfig();
    const seed = 2_810_952_732;
    const first = findBestPairings({ players: ps, teamSize: 2, seed }).best;
    const shown = new Set<string>([first.key]);
    let current = first.teams;
    const seen = [first.teams];

    for (let click = 0; click < 6; click++) {
      let found = null;
      for (let attempt = 0; attempt < 2 && !found; attempt++) {
        const { pool } = findBestPairings({
          players: ps,
          teamSize: 2,
          seed: (seed + (click * 2 + attempt) * 7919) >>> 0,
          restarts: config.RESTARTS,
          sampleCount: 1500,
        });
        found = pickReshuffleCandidate({ pool, current, shownKeys: shown });
      }
      expect(found).not.toBeNull();
      shown.add(found!.key);
      current = found!.teams;
      seen.push(found!.teams);
    }

    const teamKey = (t: string[]) => [...t].sort().join("|");
    // Teams that differ from the previous pairing on each reshuffle. Without
    // sampling only 2-4 of the 8 teams changed per click (the top pairs stayed
    // put); with it, nearly all do.
    const changedPerClick = seen.slice(1).map((pairing, i) => {
      const before = seen[i].map(teamKey);
      return pairing.filter((t) => !before.includes(teamKey(t))).length;
    });
    expect(Math.min(...changedPerClick)).toBeGreaterThanOrEqual(6);
    // And no team of the first pairing survives every reshuffle.
    const stuck = first.teams.filter((team) =>
      seen.every((pairing) => pairing.some((t) => teamKey(t) === teamKey(team))),
    );
    expect(stuck).toHaveLength(0);
  });

  it("returns null when everything is locked", () => {
    const ps = players([3, 3, 3, 3]);
    const { best, pool } = findBestPairings({
      players: ps,
      teamSize: 2,
      lockedTeams: [["p0", "p1"], ["p2", "p3"]],
      seed: 1,
    });
    expect(pickReshuffleCandidate({ pool, current: best.teams, shownKeys: new Set() })).toBeNull();
  });

  it("'allow less balanced' widens the tolerance", () => {
    const ps = players([5, 4, 3, 3, 2, 1]);
    const { best, pool } = findBestPairings({ players: ps, teamSize: 2, seed: 8 });
    const strict = pickReshuffleCandidate({ pool, current: best.teams, shownKeys: new Set() });
    const loose = pickReshuffleCandidate({
      pool,
      current: best.teams,
      shownKeys: new Set(),
      allowLessBalanced: true,
      config: { LESS_BALANCED_MULTIPLIER: 1000 },
    });
    expect(loose === null ? 0 : 1).toBeGreaterThanOrEqual(strict === null ? 0 : 1);
  });
});

describe("chooseReserve", () => {
  const ps = players([3, 3, 3, 3, 3]);

  it("picks the player with the fewest past reserve assignments", () => {
    const reserve = chooseReserve({
      players: ps,
      reserveCounts: new Map([["p0", 2], ["p1", 1], ["p2", 1], ["p3", 0], ["p4", 3]]),
      seed: 1,
    });
    expect(reserve.id).toBe("p3");
  });

  it("breaks ties by lowest confidence, then deterministically by seed", () => {
    const mixed: PairingPlayer[] = [
      { id: "a", skill: 3, confidence: 0.9 },
      { id: "b", skill: 3, confidence: 0.2 },
      { id: "c", skill: 3, confidence: 0.2 },
    ];
    const first = chooseReserve({ players: mixed, reserveCounts: new Map(), seed: 5 });
    expect(["b", "c"]).toContain(first.id);
    expect(chooseReserve({ players: mixed, reserveCounts: new Map(), seed: 5 }).id).toBe(first.id);
  });

  it("never picks an excluded (locked) player", () => {
    const reserve = chooseReserve({
      players: ps,
      reserveCounts: new Map(),
      excluded: new Set(["p0", "p1", "p2", "p3"]),
      seed: 1,
    });
    expect(reserve.id).toBe("p4");
  });
});

describe("findBestTrioPairings", () => {
  it("builds exactly one team of three and pairs for everyone else", () => {
    const ps = players([5, 5, 4, 4, 3, 2, 2, 1, 1]);
    const { best } = findBestTrioPairings({ players: ps, seed: 3 });
    const sizes = best.teams.map((t) => t.length).sort();
    expect(sizes).toEqual([2, 2, 2, 3]);
    expect(best.teams.flat().sort()).toEqual(ps.map((p) => p.id).sort());
  });

  it("is deterministic for a seed", () => {
    const ps = players([5, 5, 4, 4, 3, 2, 2, 1, 1]);
    const a = findBestTrioPairings({ players: ps, seed: 8 });
    const b = findBestTrioPairings({ players: ps, seed: 8 });
    expect(b.best.key).toBe(a.best.key);
  });

  it("never leaves out or adds to a locked pair", () => {
    const ps = players([5, 5, 4, 4, 3, 2, 2, 1, 1]);
    const { best, pool } = findBestTrioPairings({
      players: ps,
      lockedTeams: [["p0", "p1"]],
      seed: 4,
    });
    for (const pairing of [best, ...pool]) {
      expect(pairing.teams).toContainEqual(["p0", "p1"]);
    }
  });

  it("gives Reshuffle real alternatives (different trio members or placements)", () => {
    const ps = players([5, 4, 4, 3, 3, 3, 2, 2, 1, 4, 3]);
    const { best, pool } = findBestTrioPairings({ players: ps, seed: 2 });
    expect(pool.length).toBeGreaterThan(1);
    const next = pickReshuffleCandidate({ pool, current: best.teams, shownKeys: new Set([best.key]) });
    if (next) {
      expect(next.teams.filter((t) => t.length === 3)).toHaveLength(1);
    }
  });

  it("rejects an even roster or fewer than five players", () => {
    expect(() => findBestTrioPairings({ players: players([3, 3, 3, 3]), seed: 1 })).toThrow();
    expect(() => findBestTrioPairings({ players: players([3, 3, 3]), seed: 1 })).toThrow();
  });

  it("scores the trio as the mean of its three pairs", () => {
    const ps = players([5, 1, 3, 3, 3, 3, 3]);
    const byId = new Map(ps.map((p) => [p.id, p]));
    const config = resolvePairingConfig();
    const trio = ["p0", "p1", "p2"];
    const pairMean =
      (teamStrength([5, 1]) + teamStrength([5, 3]) + teamStrength([1, 3])) / 3;
    const others = [["p3", "p4"], ["p5", "p6"]];
    const strengths = [pairMean, teamStrength([3, 3]), teamStrength([3, 3])];
    const mean = strengths.reduce((a, b) => a + b) / 3;
    const variance = strengths.reduce((a, s) => a + (s - mean) ** 2, 0) / 3;
    const gap = ((4 + 2 + 2) / 3 + 0 + 0) / 3;
    const cost = balanceCost([trio, ...others], {
      byId,
      history: new Map(),
      config,
      trioPairMean: true,
    });
    expect(cost).toBeCloseTo(variance + config.LAMBDA_GAP * gap, 8);
  });
});
