-- CreateTable
CREATE TABLE "AuthAttemptWindow" (
    "routeKey" TEXT NOT NULL,
    "subjectKey" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AuthAttemptWindow_pkey" PRIMARY KEY ("routeKey", "subjectKey", "windowStart")
);

-- CreateIndex
CREATE INDEX "AuthAttemptWindow_expiresAt_idx" ON "AuthAttemptWindow"("expiresAt");
