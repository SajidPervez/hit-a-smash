import { defineConfig } from "prisma/config";

const databaseUrl = process.env.SQLITE_DATABASE_URL ?? "file:./dev.db";
process.env.DATABASE_URL = databaseUrl;

export default defineConfig({
  schema: "prisma/schema.sqlite.prisma",
  migrations: {
    path: "prisma/migrations-sqlite",
    seed: "tsx scripts/seed.ts",
  },
  datasource: {
    url: databaseUrl,
  },
});
