import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { MembershipRole, MembershipStatus } from "@/generated/prisma/enums";

export class ClubNotFoundError extends Error {
  constructor(inviteCode: string) {
    super(`No club found for invite code: ${inviteCode}`);
    this.name = "ClubNotFoundError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can do this");
    this.name = "ForbiddenError";
  }
}

// Short, human-shareable invite codes (e.g. "5M752D"): uppercase letters and
// digits, minus the easily-confused 0/O and 1/I/L so a code copied from a
// chat message or read aloud survives transcription.
const INVITE_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const INVITE_CODE_LENGTH = 6;

export const INVITE_CODE_PATTERN = new RegExp(
  `^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`,
);

function generateInviteCode(): string {
  const bytes = randomBytes(INVITE_CODE_LENGTH);
  let code = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
    code += INVITE_CODE_ALPHABET[bytes[i] % INVITE_CODE_ALPHABET.length];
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
  // Codes are uppercase by construction; forgive lowercase input and stray
  // whitespace from copy-paste so near-misses don't read as unknown clubs.
  const inviteCode = input.inviteCode.trim().toUpperCase();
  const club = await prisma.club.findUnique({
    where: { inviteCode },
  });
  if (!club || club.deletedAt) {
    throw new ClubNotFoundError(inviteCode);
  }

  // A user holds at most one membership per club (unique constraint).
  // Returning the existing one keeps double-submits and stale forms from
  // surfacing a raw unique-constraint 500 to the join form.
  const existing = await prisma.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: club.id } },
  });
  if (existing) {
    return existing;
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

export async function regenerateInviteCode(input: {
  clubId: string;
  requestedByUserId: string;
}) {
  const requesterMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: { userId: input.requestedByUserId, clubId: input.clubId },
    },
  });
  if (requesterMembership?.role !== MembershipRole.ADMIN) {
    throw new ForbiddenError();
  }

  let inviteCode = generateInviteCode();
  while (await prisma.club.findUnique({ where: { inviteCode } })) {
    inviteCode = generateInviteCode();
  }

  return prisma.club.update({
    where: { id: input.clubId },
    data: { inviteCode },
  });
}

export async function deleteClub(input: {
  clubId: string;
  requestedByUserId: string;
}) {
  const requesterMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: { userId: input.requestedByUserId, clubId: input.clubId },
    },
  });
  if (requesterMembership?.role !== MembershipRole.ADMIN) {
    throw new ForbiddenError();
  }

  const tournamentCount = await prisma.tournament.count({
    where: { clubId: input.clubId },
  });

  if (tournamentCount === 0) {
    await prisma.$transaction([
      prisma.membership.deleteMany({ where: { clubId: input.clubId } }),
      prisma.club.delete({ where: { id: input.clubId } }),
    ]);
    return { hard: true as const };
  }

  const club = await prisma.club.update({
    where: { id: input.clubId },
    data: { deletedAt: new Date() },
  });
  return { hard: false as const, club };
}

export async function getClubDetail(clubId: string) {
  const club = await prisma.club.findUnique({
    where: { id: clubId },
    include: {
      memberships: {
        include: {
          user: true,
          skillRatingsReceived: { select: { value: true } },
          skillRatingsGiven: {
            select: { membershipId: true, value: true },
          },
        },
      },
      courts: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!club) return null;

  return {
    id: club.id,
    name: club.name,
    inviteCode: club.inviteCode,
    memberships: club.memberships.map((m) => {
      // Every ranking the member has: their own self-assessment plus each
      // peer rating. skillLevel is the whole-number average of these.
      const rankingValues = [
        m.selfSkillLevel,
        ...m.skillRatingsReceived.map((rating) => rating.value),
      ].filter((value): value is number => typeof value === "number");
      const ratingCount = rankingValues.length;
      const skillAverage =
        ratingCount > 0
          ? rankingValues.reduce((total, value) => total + value, 0) /
            ratingCount
          : null;
      // Peer ratings only (the self-assessment is shown separately) —
      // a display-only aggregate; the stored club skill calculation is
      // unchanged.
      const peerValues = m.skillRatingsReceived.map((rating) => rating.value);
      return {
        id: m.id,
        userId: m.userId,
        name: m.user.name,
        role: m.role,
        status: m.status,
        // Effective club skill: the admin override when set, otherwise the
        // calculated average (self-assessment + member ratings, rounded).
        skillLevel: m.skillLevel,
        selfSkillLevel: m.selfSkillLevel,
        skillOverride: m.skillOverride ?? null,
        // The average-without-override, for context in the skill dialog.
        calculatedSkill:
          rankingValues.length > 0
            ? Math.round(
                rankingValues.reduce((total, value) => total + value, 0) /
                  rankingValues.length,
              )
            : null,
        skillAverage,
        skillRatingCount: ratingCount,
        peerRatingAverage:
          peerValues.length > 0
            ? peerValues.reduce((total, value) => total + value, 0) /
              peerValues.length
            : null,
        peerRatingCount: peerValues.length,
        // Peer ratings this member gave others (membershipId → value).
        ratingsGiven: m.skillRatingsGiven.map((r) => ({
          membershipId: r.membershipId,
          value: r.value,
        })),
        // Drives the admin setup checklist's visibility on the dashboard.
        setupChecklistDismissedAt: m.setupChecklistDismissedAt,
      };
    }),
    courts: club.courts,
  };
}
