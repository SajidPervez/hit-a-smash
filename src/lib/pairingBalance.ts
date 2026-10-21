/**
 * Pure team-balance maths shared by the pairing engine (server) and the
 * finalize screen (client), so the balance indicator always agrees with the
 * cost function.
 */

/**
 * Team strength leans toward the weaker partner because opponents target the
 * weak player: `w·min + (1−w)·max` for a pair. For teams of 3+ the "max" term
 * is the mean of the other members, which equals `max` for a pair.
 */
export function teamStrength(skills: number[], weightMin = 0.6): number {
  if (skills.length === 0) return 0;
  if (skills.length === 1) return skills[0];
  const min = Math.min(...skills);
  const sum = skills.reduce((total, s) => total + s, 0);
  const restMean = (sum - min) / (skills.length - 1);
  return weightMin * min + (1 - weightMin) * restMean;
}

/**
 * A rotating trio (three players, two on court at a time) is as strong as the
 * average of its three possible pairs.
 */
export function trioStrength(skills: number[], weightMin = 0.6): number {
  if (skills.length !== 3) return teamStrength(skills, weightMin);
  const [a, b, c] = skills;
  return (
    (teamStrength([a, b], weightMin) +
      teamStrength([a, c], weightMin) +
      teamStrength([b, c], weightMin)) /
    3
  );
}

export type BalanceLabel = "Good" | "OK" | "Poor";

export type BalanceThresholds = { goodMax: number; okMax: number };

export const DEFAULT_BALANCE_THRESHOLDS: BalanceThresholds = {
  goodMax: 0.5,
  okMax: 1.0,
};

/** Spread between the strongest and weakest team, with a Good/OK/Poor label. */
export function summarizeBalance(
  strengths: number[],
  thresholds: BalanceThresholds = DEFAULT_BALANCE_THRESHOLDS,
): { spread: number; label: BalanceLabel } {
  if (strengths.length < 2) return { spread: 0, label: "Good" };
  const spread = Math.max(...strengths) - Math.min(...strengths);
  const label: BalanceLabel =
    spread <= thresholds.goodMax
      ? "Good"
      : spread <= thresholds.okMax
        ? "OK"
        : "Poor";
  return { spread, label };
}
