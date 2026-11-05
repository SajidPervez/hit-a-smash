/**
 * Player/team colors for tournaments.
 *
 * Tournament entrants get ASSIGNED distinct colors: the Nth entrant (in the
 * tournament's stable entrant order) takes the Nth palette entry, so every
 * entrant in a tournament up to the palette size has a completely different
 * color, plus a memorable number and color name ("1 · Blue", "2 · Red").
 *
 * Individual members (leaderboards, enrollment roster) use a deterministic
 * color derived from their membershipId instead — there are more members
 * than entrants, so identity there is per-member rather than distinct.
 */

export const ENTRANT_COLORS: { name: string; hex: string }[] = [
  { name: "Blue", hex: "#5b7fff" },
  { name: "Red", hex: "#ff4d4d" },
  { name: "Green", hex: "#4ade80" },
  { name: "Gold", hex: "#f2b705" },
  { name: "Purple", hex: "#c084fc" },
  { name: "Cyan", hex: "#22d3ee" },
  { name: "Orange", hex: "#fb923c" },
  { name: "Pink", hex: "#f472b6" },
  { name: "Lime", hex: "#a3e635" },
  { name: "Teal", hex: "#2dd4bf" },
  { name: "White", hex: "#f2f4f8" },
  { name: "Silver", hex: "#9aa3b2" },
];

/**
 * An entrant colour for use as text. The palette is bright, picked for the dark
 * theme; on white it would wash out, so the light theme sets
 * --entrant-text-strength / --entrant-text-base to mix it toward black. In the
 * dark theme those variables are unset and the mix is the colour with itself.
 */
export function entrantTextColor(hex: string): string {
  return `color-mix(in oklab, ${hex} var(--entrant-text-strength, 100%), var(--entrant-text-base, ${hex}))`;
}

/** FNV-1a 32-bit — tiny, stable, good-enough spread for id strings. */
function hashId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable per-member color (used on leaderboards and the enrollment roster). */
export function membershipColor(membershipId: string): string {
  return ENTRANT_COLORS[hashId(membershipId) % ENTRANT_COLORS.length].hex;
}

export type EntrantBadge = {
  /** Entrant's assigned color. */
  color: string;
  /** Human-rememberable color name, e.g. "Blue". */
  colorName: string;
  /** 1-based entrant number, stable for the tournament. */
  number: number;
};

/**
 * Assign distinct color+number badges to entrants. Entrants arrive in the
 * tournament's stable order (server orders by id), so list position N gets
 * palette entry N — completely different colors for up to the whole palette.
 */
export function assignEntrantBadges<T extends { id: string }>(
  entrants: T[],
): Map<string, EntrantBadge> {
  const map = new Map<string, EntrantBadge>();
  entrants.forEach((entrant, index) => {
    const entry = ENTRANT_COLORS[index % ENTRANT_COLORS.length];
    map.set(entrant.id, {
      color: entry.hex,
      colorName: entry.name,
      number: index + 1,
    });
  });
  return map;
}

type EntrantMemberLike = { name: string; skillLevel?: number | null };

/**
 * "Blake Ramirez (3.0) & Nico Bergstrom (2.0)" — skills in brackets. A named
 * team reads "Net Ninjas (Blake Ramirez & Nico Bergstrom)": the name first,
 * the players in brackets without skills so the brackets don't nest.
 */
export function formatEntrantLabel(
  members: EntrantMemberLike[],
  teamName?: string | null,
): string {
  if (teamName) {
    return `${teamName} (${members.map((m) => m.name.trim()).join(" & ")})`;
  }
  return members
    .map((m) =>
      m.skillLevel != null ? `${m.name.trim()} (${m.skillLevel.toFixed(1)})` : m.name.trim(),
    )
    .join(" & ");
}
