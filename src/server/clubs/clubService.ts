import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";

export class ClubNotFoundError extends Error {
  constructor(inviteCode: string) {
    super(`No club found for invite code: ${inviteCode}`);
    this.name = "ClubNotFoundError";
  }
}

function generateInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export async function createClub(input: { userId: string; name: string }) {
  let inviteCode = generateInviteCode();
  while (await prisma.club.findUnique({ where: { inviteCode } })) {
    inviteCode = generateInviteCode();
  }

  const club = await prisma.club.create({
    data: { name: input.name, inviteCode },
  });

  const membership = await prisma.membership.create({
    data: {
      userId: input.userId,
      clubId: club.id,
      role: MembershipRole.ADMIN,
      status: MembershipStatus.PENDING,
    },
  });

  return { club, membership };
}

export async function joinClub(input: { userId: string; inviteCode: string }) {
  const club = await prisma.club.findUnique({
    where: { inviteCode: input.inviteCode },
  });
  if (!club) {
    throw new ClubNotFoundError(input.inviteCode);
  }

  return prisma.membership.create({
    data: {
      userId: input.userId,
      clubId: club.id,
      role: MembershipRole.MEMBER,
      status: MembershipStatus.PENDING,
    },
  });
}

export async function getClubDetail(clubId: string) {
  const club = await prisma.club.findUnique({
    where: { id: clubId },
    include: { memberships: { include: { user: true } } },
  });
  if (!club) return null;

  return {
    id: club.id,
    name: club.name,
    inviteCode: club.inviteCode,
    memberships: club.memberships.map((m) => ({
      id: m.id,
      userId: m.userId,
      name: m.user.name,
      role: m.role,
      status: m.status,
      skillLevel: m.skillLevel,
    })),
  };
}
