-- Additive only. Two nullable columns on "Tournament" (existing tournaments
-- keep NULL, meaning "no time plan") and one new table. No existing column,
-- row or value is changed or removed.
--
-- IF NOT EXISTS / guarded blocks make this safe to re-run: this database's
-- earlier Court and startsAt changes were applied with `db push`, not a
-- migration, so don't assume what is already there.
ALTER TABLE "Tournament" ADD COLUMN IF NOT EXISTS "matchMinutes" INTEGER;
ALTER TABLE "Tournament" ADD COLUMN IF NOT EXISTS "timeZone" TEXT;

CREATE TABLE IF NOT EXISTS "TournamentSession" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentSession_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TournamentSession_tournamentId_date_startTime_idx"
    ON "TournamentSession"("tournamentId", "date", "startTime");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'TournamentSession_tournamentId_fkey'
    ) THEN
        ALTER TABLE "TournamentSession"
            ADD CONSTRAINT "TournamentSession_tournamentId_fkey"
            FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
