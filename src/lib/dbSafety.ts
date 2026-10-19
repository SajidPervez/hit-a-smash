/**
 * Guardrails that keep automated runs (tests, seeds, agents) away from the
 * real Postgres/Neon database. Anything that writes to a remote database is a
 * manual step done by a person, never as a side effect of `npm test`.
 */

export function isLocalSqliteUrl(url: string | undefined): boolean {
  return !!url && (url === ":memory:" || url.startsWith("file:"));
}

/**
 * Tests wipe every table before each case, so they may only ever run against
 * a disposable local SQLite file whose name says it is a test database.
 */
export function assertDisposableTestDatabase(url: string | undefined): void {
  const looksDisposable =
    url === ":memory:" || (isLocalSqliteUrl(url) && /test/i.test(url!));
  if (!looksDisposable) {
    throw new Error(
      `Refusing to run tests: DATABASE_URL must be ":memory:" or a local SQLite file with "test" in its name (e.g. file:./test.db). Tests delete every row, so they never run against a remote database.`,
    );
  }
}

/**
 * Seeders and other one-off scripts write real rows. Local SQLite is always
 * fine; a remote database needs the person at the keyboard to opt in
 * explicitly on that command line.
 */
export function assertLocalOrExplicitRemote(
  url: string | undefined,
  scriptName: string,
): void {
  if (isLocalSqliteUrl(url)) return;
  if (process.env.ALLOW_REMOTE_DB_WRITE === "yes") return;
  throw new Error(
    `${scriptName} would write to a remote database. Remote database changes are manual: if you really mean it, rerun yourself with ALLOW_REMOTE_DB_WRITE=yes.`,
  );
}
