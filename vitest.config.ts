import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });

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
    // test's cleanup.
    testTimeout: 30000,
    hookTimeout: 30000,
    // Nested git worktrees (e.g. .claude/worktrees/*) carry their own copy
    // of every test file and share this same Neon dev database — running
    // them here too causes cross-tree schema/cleanup races unrelated to
    // whatever's actually being tested in this tree.
    exclude: [...configDefaults.exclude, "**/.claude/worktrees/**"],
    setupFiles: ["./vitest.setup.ts"],
    env: {
      DATABASE_URL: process.env.DATABASE_URL!,
    },
  },
});
