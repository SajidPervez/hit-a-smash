/**
 * Every tunable in the balanced-pairing algorithm lives here so nothing is
 * hard-coded in the engine. Callers can pass partial overrides.
 */
export type PairingConfig = {
  /** Weight of the self-rating in the skill blend. */
  W_SELF: number;
  /** Prior strength: how many "club mean" ratings every player starts with. */
  K: number;
  /** Raters with fewer ratings than this get no bias correction. */
  MIN_RATINGS_FOR_BIAS: number;
  /** Fraction trimmed from each end of a player's peer ratings (needs TRIM_MIN_RATINGS). */
  TRIM_PCT: number;
  /** Peer-rating count from which the trimmed mean applies. */
  TRIM_MIN_RATINGS: number;
  /** Used as the club mean when nobody has any rating yet. */
  DEFAULT_CLUB_MEAN: number;
  /** Weight on the weaker partner in team strength. */
  STRENGTH_WEIGHT_MIN: number;
  LAMBDA_GAP: number;
  LAMBDA_REPEAT: number;
  LAMBDA_UNCERT: number;
  /** Players below this confidence count as uncertain. */
  UNCERT_CONFIDENCE: number;
  MAX_ITERS: number;
  /** Stop a local search after this many iterations in a row without improvement. */
  NO_IMPROVE_STOP: number;
  RESTARTS: number;
  /** Candidate pool tolerance: bestCost + max(TOLERANCE_MIN, TOLERANCE_REL·bestCost). */
  TOLERANCE_MIN: number;
  TOLERANCE_REL: number;
  /** "Allow less balanced" multiplies the tolerance by this for one reshuffle. */
  LESS_BALANCED_MULTIPLIER: number;
  /** Balance indicator: spread at or below this is Good / OK. */
  BALANCE_GOOD_MAX: number;
  BALANCE_OK_MAX: number;
};

export const DEFAULT_PAIRING_CONFIG: PairingConfig = {
  W_SELF: 1,
  K: 1.5,
  MIN_RATINGS_FOR_BIAS: 3,
  TRIM_PCT: 0.1,
  TRIM_MIN_RATINGS: 5,
  DEFAULT_CLUB_MEAN: 3,
  STRENGTH_WEIGHT_MIN: 0.6,
  // 0.5 in the original spec. With the club-mean blend shrinking skill gaps,
  // 0.5 outweighs strength variance and pairs similar players together (5+5,
  // 1+1); 0.1 keeps the gap term as a mild tie-breaker.
  LAMBDA_GAP: 0.1,
  LAMBDA_REPEAT: 1.0,
  LAMBDA_UNCERT: 0.5,
  UNCERT_CONFIDENCE: 0.3,
  MAX_ITERS: 2000,
  NO_IMPROVE_STOP: 200,
  RESTARTS: 10,
  TOLERANCE_MIN: 0.05,
  TOLERANCE_REL: 0.1,
  LESS_BALANCED_MULTIPLIER: 3,
  BALANCE_GOOD_MAX: 0.5,
  BALANCE_OK_MAX: 1.0,
};

export function resolvePairingConfig(
  overrides: Partial<PairingConfig> = {},
): PairingConfig {
  return { ...DEFAULT_PAIRING_CONFIG, ...overrides };
}
