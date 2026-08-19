-- CreateEnum
CREATE TYPE "MatchStage" AS ENUM ('GROUP', 'KNOCKOUT');

-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "stage" "MatchStage";
