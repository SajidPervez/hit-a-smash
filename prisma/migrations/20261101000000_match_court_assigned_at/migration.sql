-- Additive only. One nullable column on "Match": when it was put on its court.
-- Existing matches keep NULL, which just means "assigned before this was
-- tracked"; their allotted time is then counted from the session start or the
-- match ahead of them. No existing column, row or value is changed or removed.
ALTER TABLE "Match" ADD COLUMN IF NOT EXISTS "courtAssignedAt" TIMESTAMP(3);
