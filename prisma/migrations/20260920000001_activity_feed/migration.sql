-- Activity feed: enums, event/reaction tables, match record timestamps,
-- and an optional user avatar.

CREATE TYPE "ActivityType" AS ENUM (
  'MATCH_COMPLETED',
  'TOURNAMENT_STARTED',
  'KNOCKOUT_STARTED',
  'TOURNAMENT_COMPLETED',
  'PLAYER_MILESTONE',
  'PARTNERSHIP_MILESTONE'
);

CREATE TYPE "ReactionType" AS ENUM (
  'FIRE',
  'CLAP',
  'WOW',
  'STRONG',
  'HEART'
);

-- Match record/update timestamps: the activity feed is ordered by when a
-- result was recorded or updated, not by when the real-world match happened.
ALTER TABLE "Match" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Match" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "Match" ADD COLUMN "resultRecordedAt" TIMESTAMP(3);
-- Optional profile avatar (initials are the fallback).
ALTER TABLE "User" ADD COLUMN "avatarUrl" TEXT;

-- CreateTable
CREATE TABLE "ActivityEvent" (
  "id" TEXT NOT NULL,
  "clubId" TEXT NOT NULL,
  "type" "ActivityType" NOT NULL,
  "matchId" TEXT,
  "tournamentId" TEXT,
  "membershipId" TEXT,
  "metadata" JSONB,
  "dedupeKey" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ActivityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActivityReaction" (
  "id" TEXT NOT NULL,
  "activityId" TEXT NOT NULL,
  "membershipId" TEXT NOT NULL,
  "type" "ReactionType" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ActivityReaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ActivityEvent_dedupeKey_key" ON "ActivityEvent" ("dedupeKey");

-- CreateIndex
CREATE INDEX "ActivityEvent_clubId_createdAt_idx" ON "ActivityEvent" ("clubId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ActivityReaction_activityId_membershipId_key" ON "ActivityReaction" ("activityId", "membershipId");

-- CreateIndex
CREATE INDEX "ActivityReaction_activityId_idx" ON "ActivityReaction" ("activityId");

-- AddForeignKey
ALTER TABLE "ActivityReaction" ADD CONSTRAINT "ActivityReaction_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "ActivityEvent" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
