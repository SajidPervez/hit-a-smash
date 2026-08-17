-- CreateEnum
CREATE TYPE "MatchSide" AS ENUM ('A', 'B');

-- CreateTable
CREATE TABLE "MatchPoint" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "scoredBy" "MatchSide" NOT NULL,
    "scoreA" INTEGER NOT NULL,
    "scoreB" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchPoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MatchPoint_matchId_sequence_key" ON "MatchPoint"("matchId", "sequence");

-- AddForeignKey
ALTER TABLE "MatchPoint" ADD CONSTRAINT "MatchPoint_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
