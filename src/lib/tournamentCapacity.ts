export type TournamentFormat = "SINGLES" | "DOUBLES" | "TEAM";

export function getEntrantUnitSize(
  format: TournamentFormat,
  teamSize?: number | null,
): number {
  if (format === "DOUBLES") return 2;
  if (format === "TEAM") return Math.max(1, teamSize ?? 1);
  return 1;
}

export function getMaximumEntrants(
  activeMemberCount: number,
  format: TournamentFormat,
  teamSize?: number | null,
): number {
  return Math.floor(
    Math.max(0, activeMemberCount) / getEntrantUnitSize(format, teamSize),
  );
}

export function getKnockoutCutoffs(maxEntrants: number): number[] {
  const cutoffs: number[] = [];
  for (let cutoff = 2; cutoff <= maxEntrants; cutoff *= 2) {
    cutoffs.push(cutoff);
  }
  return cutoffs;
}

export function getPreferredKnockoutCutoff(
  maxEntrants: number,
): number | null {
  const cutoffs = getKnockoutCutoffs(maxEntrants);
  if (cutoffs.length === 0) return null;
  return cutoffs.includes(4) ? 4 : cutoffs[cutoffs.length - 1];
}

export function getRequiredMembersForCutoff(
  cutoff: number,
  format: TournamentFormat,
  teamSize?: number | null,
): number {
  return cutoff * getEntrantUnitSize(format, teamSize);
}
