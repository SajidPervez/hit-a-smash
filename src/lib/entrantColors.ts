/**
 * Deterministic player/team colors for tournaments.
 *
 * A member's color is derived from their membershipId (stable across
 * tournaments and devices); an entrant's color is derived from the sorted
 * membershipIds it contains, so singles entrants share their player's color
 * and pairs/teams keep one stable color for the whole tournament. The same
 * membership colors are shown on leaderboards.
 */

/** Palette tuned for the dark broadcast theme — distinct at chip sizes. */
export const PLAYER_COLORS = [
  "#5b7fff", // blue
  "#ff4d4d", // red
  "#4ade80", // green
  "#f2b705", // gold
  "#c084fc", // purple
  "#22d3ee", // cyan
  "#fb923c", // orange
  "#f472b6", // pink
  "#a3e635", // lime
  "#2dd4bf", // teal
] as const;

/** FNV-1a 32-bit — tiny, stable, good-enough spread for id strings. */
function hashId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable color for a single member (used on leaderboards and rosters). */
export function membershipColor(membershipId: string): string {
  return PLAYER_COLORS[hashId(membershipId) % PLAYER_COLORS.length];
}

/** Stable color for an entrant (singles = the player's color; pair = pair color). */
export function entrantColor(membershipIds: string[]): string {
  const key = [...membershipIds].sort().join("|");
  return PLAYER_COLORS[hashId(key) % PLAYER_COLORS.length];
}

type EntrantLike = { members: { membershipId: string }[] };

/** Entrant color from any entrant-shaped object carrying members. */
export function entrantColorOf(entrant: EntrantLike): string {
  return entrantColor(entrant.members.map((m) => m.membershipId));
}
