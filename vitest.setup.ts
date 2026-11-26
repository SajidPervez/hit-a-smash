import "@testing-library/jest-dom/vitest";
import { beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { assertDisposableTestDatabase } from "@/lib/dbSafety";

// Last line of defence: never wipe tables on anything but a disposable DB.
assertDisposableTestDatabase(process.env.DATABASE_URL);

beforeEach(async () => {
  await prisma.feedback.deleteMany();
  await prisma.authAttemptWindow.deleteMany();
  await prisma.magicLinkToken.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.activityReaction.deleteMany();
  await prisma.activityFeedState.deleteMany();
  await prisma.activityEvent.deleteMany();
  await prisma.skillRating.deleteMany();
  await prisma.matchPoint.deleteMany();
  await prisma.game.deleteMany();
  await prisma.matchSubstitution.deleteMany();
  await prisma.matchLineup.deleteMany();
  await prisma.match.deleteMany();
  await prisma.court.deleteMany();
  await prisma.entrantMember.deleteMany();
  await prisma.entrant.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.pairingReshuffleLog.deleteMany();
  await prisma.tournamentSession.deleteMany();
  await prisma.tournament.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.club.deleteMany();
  await prisma.oAuthToken.deleteMany();
  await prisma.oAuthAuthorizationCode.deleteMany();
  await prisma.oAuthClient.deleteMany();
  await prisma.user.deleteMany();
});
