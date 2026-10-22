import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import { assertDisposableTestDatabase } from "./src/lib/dbSafety";

// Deliberately NOT loading .env.local: it holds the real Neon DATABASE_URL, and
// the setup file deletes every row before each test. Tests run against a
// disposable local SQLite file (created by `npm test` via the pretest script).
const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? "file:./test.db";
assertDisposableTestDatabase(testDatabaseUrl);

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: "jsdom",
    globals: true,
    // Tests share one Postgres database + a global beforeEach truncate;
    // running them in parallel workers causes cross-file FK races.
    fileParallelism: false,
    // Tests hit a real network Postgres (Neon); the 5s default timeout is
    // too tight and a timed-out test's in-flight writes can race the next
    // test's cleanup. Neon latency is variable session-to-session, and has
    // been observed to spike hard enough that even ordinary tests doing a
    // handful of sequential inserts (e.g. finalizing a multi-entrant
    // tournament) tip past 60s — hence the generous 120s default here.
    // Tests with a long, known chain of sequential round-trips (e.g.
    // live-scoring a full game point by point) still set their own even
    // higher per-test timeout.
    testTimeout: 120000,
    hookTimeout: 120000,
    // Nested git worktrees (e.g. .claude/worktrees/*) carry their own copy
    // of every test file and share this same Neon dev database — running
    // them here too causes cross-tree schema/cleanup races unrelated to
    // whatever's actually being tested in this tree.
    exclude: [...configDefaults.exclude, "**/.claude/worktrees/**"],
    setupFiles: ["./vitest.setup.ts"],
    env: {
      DATABASE_URL: testDatabaseUrl,
      // No pacing between bulk emails in tests; the pacing test sets its own.
      EMAIL_SEND_INTERVAL_MS: "0",
    },
  },
});
