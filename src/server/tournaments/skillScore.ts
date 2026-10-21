import { resolvePairingConfig, type PairingConfig } from "./pairingConfig";

export type SkillInput = {
  id: string;
  /** The player's own 1-5 assessment, if any. */
  selfRating?: number | null;
  /** Ratings other members gave this player. */
  peerRatings: { raterId: string; score: number }[];
  /** Admin override: when set it is the skill, with full confidence. */
  override?: number | null;
};

export type SkillScore = {
  skill: number;
  /** 0-1: low for few ratings or high disagreement between ratings. */
  confidence: number;
  nPeers: number;
};

const mean = (values: number[]) =>
  values.reduce((total, v) => total + v, 0) / values.length;

function stdev(values: number[]): number {
  if (values.length === 0) return 0;
  const m = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - m) ** 2)));
}

const clamp = (value: number) => Math.min(5, Math.max(1, value));

/**
 * Per-rater bias: how far a rater's scores sit above/below what everyone else
 * gave the same players. Uses a leave-one-out consensus so a rater never
 * influences the benchmark they are measured against. Raters with fewer than
 * MIN_RATINGS_FOR_BIAS comparable ratings get no correction.
 */
function raterBiases(
  players: SkillInput[],
  config: PairingConfig,
): Map<string, number> {
  const diffsByRater = new Map<string, number[]>();
  const countByRater = new Map<string, number>();
  for (const player of players) {
    const total = player.peerRatings.reduce((sum, r) => sum + r.score, 0);
    const n = player.peerRatings.length;
    for (const rating of player.peerRatings) {
      countByRater.set(rating.raterId, (countByRater.get(rating.raterId) ?? 0) + 1);
      if (n < 2) continue;
      const others = (total - rating.score) / (n - 1);
      const diffs = diffsByRater.get(rating.raterId) ?? [];
      diffs.push(rating.score - others);
      diffsByRater.set(rating.raterId, diffs);
    }
  }
  const biases = new Map<string, number>();
  for (const [raterId, count] of countByRater) {
    const diffs = diffsByRater.get(raterId);
    biases.set(
      raterId,
      count >= config.MIN_RATINGS_FOR_BIAS && diffs && diffs.length > 0
        ? mean(diffs)
        : 0,
    );
  }
  return biases;
}

/** Drops the top and bottom TRIM_PCT of a sorted list once it is long enough. */
function trimmed(values: number[], config: PairingConfig): number[] {
  if (values.length < config.TRIM_MIN_RATINGS) return values;
  const drop = Math.ceil(config.TRIM_PCT * values.length);
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.slice(drop, sorted.length - drop);
}

/**
 * Effective skill (and how sure we are of it) for every player.
 *
 * `players` should be everyone whose ratings inform the club (the whole
 * club, not just those enrolled): rater bias and the club mean are measured
 * across all of them.
 */
export function computeSkillScores(
  players: SkillInput[],
  overrides: Partial<PairingConfig> = {},
): Map<string, SkillScore> {
  const config = resolvePairingConfig(overrides);
  const biases = raterBiases(players, config);

  const prepared = players.map((player) => {
    const adjusted = player.peerRatings.map((r) =>
      clamp(r.score - (biases.get(r.raterId) ?? 0)),
    );
    const used = trimmed(adjusted, config);
    const hasSelf = typeof player.selfRating === "number";
    const weightSelf = hasSelf ? config.W_SELF : 0;
    const sum = (hasSelf ? config.W_SELF * player.selfRating! : 0) +
      used.reduce((total, v) => total + v, 0);
    const weight = weightSelf + used.length;
    return { player, adjusted, sum, weight };
  });

  // The club mean is the average of everyone's evidence-only estimate, so the
  // prior doesn't feed back into itself.
  const estimates = prepared.flatMap(({ player, sum, weight }) => {
    if (typeof player.override === "number") return [player.override];
    return weight > 0 ? [sum / weight] : [];
  });
  const clubMean = estimates.length > 0 ? mean(estimates) : config.DEFAULT_CLUB_MEAN;

  const scores = new Map<string, SkillScore>();
  for (const { player, adjusted, sum, weight } of prepared) {
    const nPeers = adjusted.length;
    if (typeof player.override === "number") {
      scores.set(player.id, { skill: player.override, confidence: 1, nPeers });
      continue;
    }
    const skill = (sum + config.K * clubMean) / (weight + config.K);
    const confidence =
      (nPeers / (nPeers + 3)) * (1 - Math.min(stdev(adjusted) / 2, 1));
    scores.set(player.id, { skill, confidence, nPeers });
  }
  return scores;
}
