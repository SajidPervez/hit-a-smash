-- Best-of-3 games becomes an explicit opt-in for GROUP_KNOCKOUT tournaments
-- (new tournaments are single-game unless the organizer enables it).
-- Existing GROUP_KNOCKOUT tournaments were created under the old always-
-- best-of-3 behavior, so preserve it for them.
ALTER TABLE "Tournament" ADD COLUMN "bestOf3" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Tournament" SET "bestOf3" = true WHERE "structure" = 'GROUP_KNOCKOUT';
