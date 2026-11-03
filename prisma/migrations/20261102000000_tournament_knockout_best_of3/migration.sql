-- Additive only. One nullable column on "Tournament": whether the knockout
-- stage (final included) is best of 3, separately from the group stage.
-- Existing tournaments keep NULL, which means "the knockout follows bestOf3",
-- exactly how they behaved before. No existing column, row or value is changed.
ALTER TABLE "Tournament" ADD COLUMN IF NOT EXISTS "knockoutBestOf3" BOOLEAN;
