-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "draftDraw" TEXT,
ADD COLUMN     "draftDrawNotifiedAt" TIMESTAMP(3),
ADD COLUMN     "draftDrawPublishedAt" TIMESTAMP(3);
