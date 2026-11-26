/**
 * Scopes an agent can hold. They only ever narrow what the signed-in user can
 * already do — a scope never grants a permission the user's club role lacks.
 *
 * - `read`:  list and view the user's clubs, tournaments, matches, standings.
 * - `write`: also change things (record scores, enroll, create tournaments...).
 *            Implies `read`.
 */
export const SCOPES = ["read", "write"] as const;
export type McpScope = (typeof SCOPES)[number];

export const SCOPE_DESCRIPTIONS: Record<McpScope, string> = {
  read: "View your clubs, members, tournaments, matches and standings",
  write:
    "Make changes for you: record scores, enroll in tournaments, manage tournaments and courts you administer",
};

/** `write` implies `read`; the result is de-duplicated in canonical order. */
export function normalizeScopes(scopes: Iterable<McpScope>): McpScope[] {
  const set = new Set(scopes);
  if (set.has("write")) set.add("read");
  return SCOPES.filter((scope) => set.has(scope));
}

export function formatScope(scopes: Iterable<McpScope>): string {
  return normalizeScopes(scopes).join(" ");
}

/** Stored scope string -> scopes. Unknown words are dropped. */
export function parseStoredScope(raw: string): McpScope[] {
  return normalizeScopes(
    raw
      .split(/\s+/)
      .filter((word): word is McpScope =>
        (SCOPES as readonly string[]).includes(word),
      ),
  );
}

/**
 * Scopes asked for in an authorization request. No `scope` parameter at all
 * means "the default", which is everything we support (the consent screen lets
 * the person drop `write`). Words we don't recognise are ignored, but a request
 * that names scopes and recognises none of them is invalid.
 */
export function parseRequestedScope(
  raw: string | null | undefined,
): McpScope[] | null {
  const words = (raw ?? "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return normalizeScopes(SCOPES);
  const known = words.filter((word): word is McpScope =>
    (SCOPES as readonly string[]).includes(word),
  );
  return known.length > 0 ? normalizeScopes(known) : null;
}

export function hasScope(granted: readonly McpScope[], needed: McpScope) {
  return granted.includes(needed);
}
