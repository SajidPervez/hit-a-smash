import { teamStrength } from "@/lib/pairingBalance";
import { resolvePairingConfig, type PairingConfig } from "./pairingConfig";

export type PairingPlayer = {
  id: string;
  skill: number;
  /** 0-1; see computeSkillScores. */
  confidence: number;
};

/** Times each unordered pair has partnered before, keyed by `pairKey`. */
export type PartnerHistory = ReadonlyMap<string, number>;

export type Pairing = {
  /** Member ids per team; locked teams come first. */
  teams: string[][];
  cost: number;
  /** The strength-variance + gap part of `cost`; see balanceCost. */
  balance: number;
  /** Order-independent identity of the pairing, for de-duplication. */
  key: string;
};

export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Small deterministic PRNG so the same seed always gives the same result. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash for deriving a default seed from an id. */
export function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** The seed used when the caller doesn't pass one: derived from the roster. */
export function defaultPairingSeed(ids: string[]): number {
  return hashSeed([...ids].sort().join(","));
}

export function pairingKey(teams: string[][]): string {
  return teams
    .map((team) => [...team].sort().join(","))
    .sort()
    .join("|");
}

type Context = {
  byId: Map<string, PairingPlayer>;
  history: PartnerHistory;
  config: PairingConfig;
  /**
   * Doubles with one rotating trio: a team of three is scored as the mean of
   * its three possible pairs (only two ever play at once), instead of the
   * generalised weaker-member formula used for fixed teams of three.
   */
  trioPairMean?: boolean;
};

type CostContext = Pick<Context, "byId" | "history" | "config" | "trioPairMean">;

function teamPairs(team: string[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < team.length; i++) {
    for (let j = i + 1; j < team.length; j++) pairs.push([team[i], team[j]]);
  }
  return pairs;
}

/**
 * Lower is better:
 *   variance(team strengths)
 * + λ_GAP    · mean(skill gap inside a team)
 * + λ_REPEAT · Σ times each teammate pair has partnered before
 * + λ_UNCERT · number of teammate pairs that are both low-confidence
 */
export function pairingCost(teams: string[][], ctx: CostContext): number {
  return costParts(teams, ctx).total;
}

/**
 * The part of the cost that measures how even the teams are (strength
 * variance + the within-team gap term). Reshuffle's tolerance scales with
 * this, not the whole cost: the repeat/uncertainty penalties can be large
 * constants (e.g. nobody has peer ratings yet) and would otherwise make
 * "equally balanced" far looser than it sounds.
 */
export function balanceCost(teams: string[][], ctx: CostContext): number {
  return costParts(teams, ctx).balance;
}

function strengthOfTeam(team: string[], ctx: CostContext): number {
  const skills = team.map((id) => ctx.byId.get(id)!.skill);
  const w = ctx.config.STRENGTH_WEIGHT_MIN;
  if (ctx.trioPairMean && skills.length === 3) {
    const pairs = [
      [skills[0], skills[1]],
      [skills[0], skills[2]],
      [skills[1], skills[2]],
    ];
    return pairs.reduce((total, p) => total + teamStrength(p, w), 0) / 3;
  }
  return teamStrength(skills, w);
}

function gapOfTeam(team: string[], ctx: CostContext): number {
  const skills = team.map((id) => ctx.byId.get(id)!.skill);
  if (ctx.trioPairMean && skills.length === 3) {
    return (
      (Math.abs(skills[0] - skills[1]) +
        Math.abs(skills[0] - skills[2]) +
        Math.abs(skills[1] - skills[2])) /
      3
    );
  }
  return Math.max(...skills) - Math.min(...skills);
}

function costParts(
  teams: string[][],
  ctx: CostContext,
): { total: number; balance: number } {
  const { byId, history, config } = ctx;
  if (teams.length === 0) return { total: 0, balance: 0 };

  const strengths = teams.map((team) => strengthOfTeam(team, ctx));
  const meanStrength =
    strengths.reduce((total, s) => total + s, 0) / strengths.length;
  const variance =
    strengths.reduce((total, s) => total + (s - meanStrength) ** 2, 0) /
    strengths.length;

  let gapTotal = 0;
  let repeats = 0;
  let uncertain = 0;
  for (const team of teams) {
    gapTotal += gapOfTeam(team, ctx);
    for (const [a, b] of teamPairs(team)) {
      repeats += history.get(pairKey(a, b)) ?? 0;
      if (
        byId.get(a)!.confidence < config.UNCERT_CONFIDENCE &&
        byId.get(b)!.confidence < config.UNCERT_CONFIDENCE
      ) {
        uncertain++;
      }
    }
  }

  const balance = variance + config.LAMBDA_GAP * (gapTotal / teams.length);
  return {
    balance,
    total:
      balance +
      config.LAMBDA_REPEAT * repeats +
      config.LAMBDA_UNCERT * uncertain,
  };
}

function sortBySkill(players: PairingPlayer[]): PairingPlayer[] {
  return [...players].sort(
    (a, b) => b.skill - a.skill || (a.id < b.id ? -1 : 1),
  );
}

/**
 * Starting point: strongest with weakest ("fold") for pairs. For larger
 * teams, a snake draft gives the same "mix high and low" effect.
 */
function foldStart(players: PairingPlayer[], teamSize: number): string[][] {
  const sorted = sortBySkill(players);
  const n = sorted.length;
  if (teamSize === 2) {
    const teams: string[][] = [];
    for (let i = 0; i < n / 2; i++) teams.push([sorted[i].id, sorted[n - 1 - i].id]);
    return teams;
  }
  const numTeams = n / teamSize;
  const teams: string[][] = Array.from({ length: numTeams }, () => []);
  let team = 0;
  let dir: 1 | -1 = 1;
  for (const player of sorted) {
    teams[team].push(player.id);
    if (dir === 1) {
      if (team === numTeams - 1) dir = -1;
      else team++;
    } else if (team === 0) dir = 1;
    else team--;
  }
  return teams;
}

function shuffledStart(
  players: PairingPlayer[],
  teamSize: number,
  rng: () => number,
): string[][] {
  const ids = sortBySkill(players).map((p) => p.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const teams: string[][] = [];
  for (let i = 0; i < ids.length; i += teamSize) teams.push(ids.slice(i, i + teamSize));
  return teams;
}

const EPSILON = 1e-9;

/**
 * Swap-based local search over the non-locked teams: pick two teams at
 * random, try swapping one member from each, keep the best swap if it lowers
 * the cost. Stops early after NO_IMPROVE_STOP iterations without progress.
 */
function localSearch(
  start: string[][],
  lockedCount: number,
  ctx: Context,
  rng: () => number,
): string[][] {
  const { config } = ctx;
  let teams = start.map((team) => [...team]);
  let cost = pairingCost(teams, ctx);
  const freeCount = teams.length - lockedCount;
  if (freeCount < 2) return teams;

  let sinceImprovement = 0;
  for (let iter = 0; iter < config.MAX_ITERS; iter++) {
    if (sinceImprovement >= config.NO_IMPROVE_STOP) break;
    const i = lockedCount + Math.floor(rng() * freeCount);
    let j = lockedCount + Math.floor(rng() * (freeCount - 1));
    if (j >= i) j++;

    let bestSwap: { teams: string[][]; cost: number } | null = null;
    for (let a = 0; a < teams[i].length; a++) {
      for (let b = 0; b < teams[j].length; b++) {
        const candidate = teams.map((team) => [...team]);
        [candidate[i][a], candidate[j][b]] = [candidate[j][b], candidate[i][a]];
        const candidateCost = pairingCost(candidate, ctx);
        if (candidateCost < cost - EPSILON && (!bestSwap || candidateCost < bestSwap.cost)) {
          bestSwap = { teams: candidate, cost: candidateCost };
        }
      }
    }
    if (bestSwap) {
      teams = bestSwap.teams;
      cost = bestSwap.cost;
      sinceImprovement = 0;
    } else {
      sinceImprovement++;
    }
  }
  return teams;
}

/** Allowed extra cost: max(TOLERANCE_MIN, TOLERANCE_REL × the best pairing's balance cost). */
function toleranceFor(balanceScale: number, config: PairingConfig, multiplier = 1) {
  return (
    Math.max(config.TOLERANCE_MIN, config.TOLERANCE_REL * balanceScale) *
    multiplier
  );
}

export type FindPairingsInput = {
  players: PairingPlayer[];
  teamSize: number;
  history?: PartnerHistory;
  /** Teams the admin wants kept together. */
  lockedTeams?: string[][];
  seed: number;
  restarts?: number;
  config?: Partial<PairingConfig>;
  /**
   * Scales how far from each restart's result a pairing may be and still join
   * the pool (default 1). Reshuffle's "allow less balanced" raises this so the
   * pool actually contains the looser alternatives it is asking for.
   */
  toleranceMultiplier?: number;
  /**
   * Extra random pairings to try (default 0). Local search plus one-swap
   * neighbours only reaches pairings close to a few results, so on rosters
   * where many pairings are about equally good (tight skill ranges) the pool
   * is a handful of near-identical variants. Sampling random pairings and
   * keeping those within tolerance gives Reshuffle genuinely different options.
   */
  sampleCount?: number;
};

/** Cap on sampled pairings added to the pool, to keep it (and trio placement) small. */
const MAX_SAMPLED_POOL = 200;

export class InvalidPairingInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPairingInputError";
  }
}

/**
 * Pairs an even-sized set into teams of `teamSize`. Returns the lowest-cost
 * pairing and a pool of other distinct pairings that are nearly as good (used
 * by Reshuffle). Deterministic for a given seed.
 */
export function findBestPairings(input: FindPairingsInput): {
  best: Pairing;
  pool: Pairing[];
} {
  const config = resolvePairingConfig(input.config);
  const { teamSize } = input;
  const history = input.history ?? new Map();
  const lockedTeams = input.lockedTeams ?? [];
  const byId = new Map(input.players.map((p) => [p.id, p]));
  const ctx: Context = { byId, history, config };

  const lockedIds = new Set<string>();
  for (const team of lockedTeams) {
    if (team.length !== teamSize) {
      throw new InvalidPairingInputError(
        `A locked team must have exactly ${teamSize} players`,
      );
    }
    for (const id of team) {
      if (!byId.has(id) || lockedIds.has(id)) {
        throw new InvalidPairingInputError(
          `Locked player ${id} is unknown or locked twice`,
        );
      }
      lockedIds.add(id);
    }
  }
  const free = input.players.filter((p) => !lockedIds.has(p.id));
  if (free.length % teamSize !== 0) {
    throw new InvalidPairingInputError(
      `Cannot split ${free.length} players into teams of ${teamSize}`,
    );
  }
  if (input.players.length === 0) {
    throw new InvalidPairingInputError("No players to pair");
  }

  const lockedCount = lockedTeams.length;
  const rng = createRng(input.seed);
  const restarts = Math.max(1, input.restarts ?? config.RESTARTS);

  const pool = new Map<string, Pairing>();
  const record = (teams: string[][]) => {
    const key = pairingKey(teams);
    if (!pool.has(key)) {
      const parts = costParts(teams, ctx);
      pool.set(key, {
        teams: teams.map((t) => [...t]),
        cost: parts.total,
        balance: parts.balance,
        key,
      });
    }
  };

  for (let r = 0; r < restarts; r++) {
    const startFree =
      free.length === 0
        ? []
        : r === 0
          ? foldStart(free, teamSize)
          : shuffledStart(free, teamSize, rng);
    const start = [...lockedTeams.map((t) => [...t]), ...startFree];
    const finalTeams = localSearch(start, lockedCount, ctx, rng);
    const final = costParts(finalTeams, ctx);
    record(finalTeams);

    // Ratings are coarse, so many neighbours are almost as good. Keep those
    // close to this restart's result so Reshuffle has real alternatives.
    const bound =
      final.total +
      toleranceFor(final.balance, config, input.toleranceMultiplier ?? 1);
    for (let i = lockedCount; i < finalTeams.length; i++) {
      for (let j = i + 1; j < finalTeams.length; j++) {
        for (let a = 0; a < finalTeams[i].length; a++) {
          for (let b = 0; b < finalTeams[j].length; b++) {
            const candidate = finalTeams.map((team) => [...team]);
            [candidate[i][a], candidate[j][b]] = [candidate[j][b], candidate[i][a]];
            const candidateCost = pairingCost(candidate, ctx);
            if (candidateCost <= bound) record(candidate);
          }
        }
      }
    }
  }

  const samples = input.sampleCount ?? 0;
  if (samples > 0 && free.length > 0) {
    const anchor = [...pool.values()].reduce((a, b) => (b.cost < a.cost ? b : a));
    // The same threshold pickReshuffleCandidate applies, so everything added
    // here is a pairing the picker may legitimately choose.
    const threshold =
      anchor.cost +
      toleranceFor(anchor.balance, config, input.toleranceMultiplier ?? 1);
    let added = 0;
    for (let s = 0; s < samples && added < MAX_SAMPLED_POOL; s++) {
      const teams = [
        ...lockedTeams.map((t) => [...t]),
        ...shuffledStart(free, teamSize, rng),
      ];
      if (costParts(teams, ctx).total > threshold) continue;
      const before = pool.size;
      record(teams);
      if (pool.size > before) added++;
    }
  }

  const ranked = [...pool.values()].sort(
    (a, b) => a.cost - b.cost || (a.key < b.key ? -1 : 1),
  );
  return { best: ranked[0], pool: ranked };
}

function sharedPairCount(a: string[][], b: string[][]): number {
  const inA = new Set(a.flatMap((team) => teamPairs(team).map(([x, y]) => pairKey(x, y))));
  let shared = 0;
  for (const team of b) {
    for (const [x, y] of teamPairs(team)) if (inA.has(pairKey(x, y))) shared++;
  }
  return shared;
}

/**
 * Picks the next Reshuffle result from the pool: a pairing that has not been
 * shown yet, whose cost is within tolerance of the best, sharing the fewest
 * pairs with the current pairing. Returns null if there is none.
 */
export function pickReshuffleCandidate(input: {
  pool: Pairing[];
  current: string[][];
  shownKeys: ReadonlySet<string>;
  config?: Partial<PairingConfig>;
  allowLessBalanced?: boolean;
}): Pairing | null {
  const config = resolvePairingConfig(input.config);
  if (input.pool.length === 0) return null;
  const best = input.pool.reduce((a, b) => (b.cost < a.cost ? b : a));
  const threshold =
    best.cost +
    toleranceFor(
      best.balance,
      config,
      input.allowLessBalanced ? config.LESS_BALANCED_MULTIPLIER : 1,
    );
  const currentKey = pairingKey(input.current);

  let chosen: { pairing: Pairing; shared: number } | null = null;
  for (const pairing of input.pool) {
    if (pairing.cost > threshold) continue;
    if (pairing.key === currentKey || input.shownKeys.has(pairing.key)) continue;
    const shared = sharedPairCount(input.current, pairing.teams);
    if (
      !chosen ||
      shared < chosen.shared ||
      (shared === chosen.shared && pairing.cost < chosen.pairing.cost)
    ) {
      chosen = { pairing, shared };
    }
  }
  return chosen?.pairing ?? null;
}

/**
 * Chooses who sits out as the reserve: fewest past reserve assignments, then
 * lowest confidence, then a seeded random pick. Players in `excluded` (e.g.
 * locked pairs) are never chosen.
 */
export function chooseReserve(input: {
  players: PairingPlayer[];
  reserveCounts: ReadonlyMap<string, number>;
  excluded?: ReadonlySet<string>;
  seed: number;
}): PairingPlayer {
  const candidates = input.players.filter((p) => !input.excluded?.has(p.id));
  if (candidates.length === 0) {
    throw new InvalidPairingInputError("No player is available to be the reserve");
  }
  const count = (p: PairingPlayer) => input.reserveCounts.get(p.id) ?? 0;
  const fewest = Math.min(...candidates.map(count));
  const byCount = candidates.filter((p) => count(p) === fewest);
  const lowest = Math.min(...byCount.map((p) => p.confidence));
  const tied = byCount
    .filter((p) => p.confidence === lowest)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  return tied[Math.floor(createRng(input.seed)() * tied.length)];
}


const TRIO_LIGHT_RESTARTS = 3;
const TRIO_CANDIDATES_PER_GROUP = 6;

/**
 * Who could be left out to form the trio: every unlocked player in small
 * rosters; in large ones just the 6 least certain plus the 6 closest to the
 * median skill, which keeps the search quick.
 */
function trioCandidates(players: PairingPlayer[]): PairingPlayer[] {
  if (players.length <= 2 * TRIO_CANDIDATES_PER_GROUP) return players;
  const byConfidence = [...players].sort(
    (a, b) => a.confidence - b.confidence || (a.id < b.id ? -1 : 1),
  );
  const skills = players.map((p) => p.skill).sort((a, b) => a - b);
  const median = skills[Math.floor(skills.length / 2)];
  const byMedian = [...players].sort(
    (a, b) =>
      Math.abs(a.skill - median) - Math.abs(b.skill - median) ||
      (a.id < b.id ? -1 : 1),
  );
  const picked = new Map<string, PairingPlayer>();
  for (const p of byConfidence.slice(0, TRIO_CANDIDATES_PER_GROUP)) picked.set(p.id, p);
  for (const p of byMedian.slice(0, TRIO_CANDIDATES_PER_GROUP)) picked.set(p.id, p);
  return [...picked.values()];
}

export type TrioPairingInput = {
  /** An odd number of players, at least 5. */
  players: PairingPlayer[];
  history?: PartnerHistory;
  /** Pairs the admin wants kept together; never left out or made into the trio. */
  lockedTeams?: string[][];
  seed: number;
  restarts?: number;
  config?: Partial<PairingConfig>;
  /** See FindPairingsInput.toleranceMultiplier. */
  toleranceMultiplier?: number;
  /** See FindPairingsInput.sampleCount; applied to each leave-out candidate. */
  sampleCount?: number;
};

/**
 * Odd doubles roster, rotating-trio strategy. One player is left out of the
 * even pairing and then joins the team where the overall cost ends up lowest;
 * the left-out player is whichever choice gives the cheapest final pairing.
 * Returns the best pairing (exactly one team of 3, the rest pairs) and a pool
 * of near-equal alternatives (different trio members or placements) for
 * Reshuffle.
 */
export function findBestTrioPairings(input: TrioPairingInput): {
  best: Pairing;
  pool: Pairing[];
  /** The player added to a pair to make the trio. */
  joiner: string;
} {
  const config = resolvePairingConfig(input.config);
  const history = input.history ?? new Map();
  const lockedTeams = input.lockedTeams ?? [];
  const byId = new Map(input.players.map((p) => [p.id, p]));
  const ctx: Context = { byId, history, config, trioPairMean: true };

  if (input.players.length < 5 || input.players.length % 2 === 0) {
    throw new InvalidPairingInputError(
      "A rotating trio needs an odd number of players, at least 5",
    );
  }
  const lockedIds = new Set(lockedTeams.flat());
  const eligible = input.players.filter((p) => !lockedIds.has(p.id));
  if (eligible.length === 0) {
    throw new InvalidPairingInputError("Every player is in a locked pair");
  }

  const all = new Map<string, Pairing & { joiner: string }>();
  const consider = (teams: string[][], joiner: string) => {
    const key = pairingKey(teams);
    if (all.has(key)) return;
    const parts = costParts(teams, ctx);
    all.set(key, {
      teams: teams.map((t) => [...t]),
      cost: parts.total,
      balance: parts.balance,
      key,
      joiner,
    });
  };
  const placements = (pairing: string[][], joiner: string) => {
    for (let i = lockedTeams.length; i < pairing.length; i++) {
      const teams = pairing.map((t) => [...t]);
      teams[i] = [...teams[i], joiner];
      consider(teams, joiner);
    }
  };

  const evaluate = (candidate: PairingPlayer, restarts: number) => {
    const rest = input.players.filter((p) => p.id !== candidate.id);
    const found = findBestPairings({
      players: rest,
      teamSize: 2,
      history,
      lockedTeams,
      seed: input.seed,
      restarts,
      config: input.config,
      toleranceMultiplier: input.toleranceMultiplier,
      sampleCount: input.sampleCount,
    });
    for (const pairing of found.pool) placements(pairing.teams, candidate.id);
    return found;
  };

  for (const candidate of trioCandidates(eligible)) {
    evaluate(candidate, TRIO_LIGHT_RESTARTS);
  }
  const lightBest = [...all.values()].sort(
    (a, b) => a.cost - b.cost || (a.key < b.key ? -1 : 1),
  )[0];

  // Polish the chosen leave-out with the full number of restarts.
  const chosen = byId.get(lightBest.joiner)!;
  evaluate(chosen, Math.max(1, input.restarts ?? config.RESTARTS));

  const ranked = [...all.values()].sort(
    (a, b) => a.cost - b.cost || (a.key < b.key ? -1 : 1),
  );
  const toPairing = (p: Pairing): Pairing => ({
    teams: p.teams,
    cost: p.cost,
    balance: p.balance,
    key: p.key,
  });
  return {
    best: toPairing(ranked[0]),
    pool: ranked.map(toPairing),
    joiner: ranked[0].joiner,
  };
}
