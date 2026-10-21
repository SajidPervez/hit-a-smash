-- CreateEnum
CREATE TYPE "OddPlayerStrategy" AS ENUM ('RESERVE', 'WAIT');

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN "oddPlayerStrategy" "OddPlayerStrategy",
ADD COLUMN "reserveMembershipId" TEXT;

-- CreateTable
CREATE TABLE "PairingReshuffleLog" (
    "id" TEXT NOT NULL,
    "tournamentId" TEXT NOT NULL,
    "adminUserId" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "costBefore" DOUBLE PRECISION NOT NULL,
    "costAfter" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PairingReshuffleLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PairingReshuffleLog_tournamentId_idx" ON "PairingReshuffleLog"("tournamentId");

-- AddForeignKey
ALTER TABLE "PairingReshuffleLog" ADD CONSTRAINT "PairingReshuffleLog_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
