import { defineConfig } from "vitest/config";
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
    setupFiles: ["./vitest.setup.ts"],
    env: {
      DATABASE_URL: process.env.DATABASE_URL!,
    },
  },
});
