import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: "jsdom",
    globals: true,
    // Test files share one SQLite file + a global beforeEach truncate;
    // running them in parallel workers causes cross-file FK races.
    fileParallelism: false,
    setupFiles: ["./vitest.setup.ts"],
    env: {
      DATABASE_URL: "file:./prisma/test.db",
    },
  },
});
