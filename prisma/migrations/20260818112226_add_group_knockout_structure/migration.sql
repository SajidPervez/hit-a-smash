-- CreateEnum
CREATE TYPE "TournamentStructure" AS ENUM ('SINGLE_ELIMINATION', 'GROUP_KNOCKOUT');

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "knockoutCutoff" INTEGER,
ADD COLUMN     "structure" "TournamentStructure" NOT NULL DEFAULT 'SINGLE_ELIMINATION';

-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "gameNumber" INTEGER NOT NULL,
    "scoreA" INTEGER NOT NULL,
    "scoreB" INTEGER NOT NULL,
    "winnerSide" "MatchSide" NOT NULL,

    CONSTRAINT "Game_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_matchId_gameNumber_key" ON "Game"("matchId", "gameNumber");

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
