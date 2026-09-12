-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "title" TEXT;

-- Backfill existing tournaments with a month/year title.
UPDATE "Tournament"
SET "title" = trim(to_char("createdAt", 'FMMonth YYYY')) || ' Tournament'
WHERE "title" IS NULL;

-- AlterTable
ALTER TABLE "Tournament" ALTER COLUMN "title" SET NOT NULL;
