-- Additive only. One nullable column on "Match": an admin-set place in the
-- club's play order, used to bring matches forward. Existing matches keep NULL,
-- which means "no override", so every queue plays in the same order as before.
-- No existing column, row or value is changed or removed.
ALTER TABLE "Match" ADD COLUMN IF NOT EXISTS "playRank" INTEGER;
