-- AlterTable: additive only. One new nullable column; existing entrants keep
-- no name (NULL), so they display exactly as before. No existing column, row
-- or value is changed or removed.
ALTER TABLE "Entrant" ADD COLUMN     "name" TEXT;
