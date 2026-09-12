import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Local dev/CLI env vars come from `.env.local` (pulled via `vercel env pull`);
// Vercel deployments inject env vars directly, no .env file needed there.
dotenv.config({ path: ".env.local" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx scripts/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_URL"]!,
  },
});
