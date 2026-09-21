-- Feed freshness is represented by one cursor per club membership. Existing
-- events stay historical; only new or meaningfully corrected data is fresh.

ALTER TABLE "ActivityEvent"
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "lastMeaningfulUpdateAt" TIMESTAMP(3);

CREATE TABLE "ActivityFeedState" (
  "id" TEXT NOT NULL,
  "membershipId" TEXT NOT NULL,
  "lastSeenAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ActivityFeedState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ActivityFeedState_membershipId_key"
  ON "ActivityFeedState"("membershipId");
