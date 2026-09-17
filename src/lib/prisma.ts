import dotenv from "dotenv";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaClient as SqlitePrismaClient } from "@/generated/prisma-sqlite/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { neonConfig } from "@neondatabase/serverless";
import ws from "ws";

neonConfig.webSocketConstructor = ws;
dotenv.config({ path: ".env.local" });


const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
const connectionString = process.env.DATABASE_URL!;
const isSqlite =
  connectionString === ":memory:" || connectionString.startsWith("file:");
const isNeon =
  !isSqlite && new URL(connectionString).hostname.endsWith(".neon.tech");

function createPrismaClient(): PrismaClient {
  if (isSqlite) {
    return new SqlitePrismaClient({
      adapter: new PrismaBetterSqlite3({ url: connectionString }),
    }) as unknown as PrismaClient;
  }

  const adapter = isNeon
    ? new PrismaNeon({ connectionString })
    : new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
