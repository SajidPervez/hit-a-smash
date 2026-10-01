import "@testing-library/jest-dom/vitest";
import { beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";

beforeEach(async () => {
  await prisma.feedback.deleteMany();
  await prisma.authAttemptWindow.deleteMany();
  await prisma.magicLinkToken.deleteMany();
  await prisma.session.deleteMany();
  await prisma.matchPoint.deleteMany();
  await prisma.game.deleteMany();
  await prisma.match.deleteMany();
  await prisma.entrantMember.deleteMany();
  await prisma.entrant.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.tournament.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.club.deleteMany();
  await prisma.user.deleteMany();
});
