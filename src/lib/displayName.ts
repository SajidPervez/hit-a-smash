/**
 * Formats a display name for headings and greetings.
 *
 * Social sign-in providers hand us raw profile names, which users sometimes
 * fill in all-lowercase ("sp guzara") or ALL-CAPS ("ANA"). Rendered as-is
 * those read as broken, so names that are uniformly cased get title-cased
 * ("Sp Guzara", "Ana"), while mixed-case names ("McDonald", "deVries") are
 * left exactly as the person wrote them.
 */
export function formatDisplayName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) return "Player";
  if (!/\p{L}/u.test(name)) return name;

  const letters = name.replace(/[^\p{L}]/gu, "");
  const isUniform =
    letters === letters.toLowerCase() || letters === letters.toUpperCase();
  if (!isUniform) return name;

  return name.replace(/\p{L}+/gu, (word) =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
  );
}