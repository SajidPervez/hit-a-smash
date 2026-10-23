-- AlterTable: additive only. One new nullable column; no existing column,
-- row or value is changed or removed by this statement.
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- Backfill: accounts that exist before email verification shipped are trusted
-- as they are, so their owners are not treated as unverified (an unverified
-- password account has its password cleared the first time someone proves
-- they own the email through Google or a magic link). This only fills the new
-- column; it does not touch any existing column. Delete this statement if you
-- want the migration to be pure DDL, but then EVERY existing password account
-- would count as unverified.
UPDATE "User" SET "emailVerifiedAt" = "createdAt" WHERE "emailVerifiedAt" IS NULL;
