-- Additive only. One nullable column on "Tournament"; existing tournaments keep
-- NULL, which means projected sessions fall on every day, exactly as before.
-- No existing column, row or value is changed or removed.
ALTER TABLE "Tournament" ADD COLUMN IF NOT EXISTS "repeatWeekdays" TEXT;
