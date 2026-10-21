/**
 * Deterministic dummy-data seeder for manual QA. Run with:
 *   npx prisma db seed
 *
 * It creates two clubs with active rosters and leaves four tournaments in
 * ENROLLING so the enrollment and pairing flows can be exercised in the UI.
 * All seeded accounts use the password below.
 */
import { prisma } from "../src/lib/prisma";
import { signUp } from "../src/server/auth/authService";
import { createClub } from "../src/server/clubs/clubService";
import { submitSkillLevel } from "../src/server/onboarding/onboardingService";
import { enrollMember } from "../src/server/tournaments/enrollmentService";
import {
  createTournament,
  finalizeTournament,
} from "../src/server/tournaments/tournamentService";
import { recordMatchResult } from "../src/server/tournaments/matchService";
import { assertLocalOrExplicitRemote } from "../src/lib/dbSafety";

assertLocalOrExplicitRemote(process.env.DATABASE_URL, "db:seed");

const PASSWORD = "password123";

type SeedMember = {
  name: string;
  email: string;
  skill: number;
  includeInDoubles?: boolean;
};

type SeedClub = {
  name: string;
  admin: SeedMember;
  members: SeedMember[];
};

const CLUBS: SeedClub[] = [
  {
    name: "Summit Shuttle Club",
    admin: { name: "Ana Ito", email: "ana@example.com", skill: 5 },
    members: [
      { name: "Ben Carter", email: "ben@example.com", skill: 4 },
      { name: "Cleo Diaz", email: "cleo@example.com", skill: 4 },
      { name: "Dev Patel", email: "dev@example.com", skill: 3 },
      { name: "Ella Fox", email: "ella@example.com", skill: 2 },
      { name: "Finn Ng", email: "finn@example.com", skill: 1 },
      { name: "Grace Lim", email: "grace@example.com", skill: 5 },
      { name: "Hugo Martin", email: "hugo@example.com", skill: 3 },
      { name: "Iris Wong", email: "iris@example.com", skill: 2 },
      { name: "Jon Bell", email: "jon@example.com", skill: 4 },
      { name: "Keira Shah", email: "keira@example.com", skill: 1 },
      { name: "Luca Rossi", email: "luca@example.com", skill: 3 },
      { name: "Maya Singh", email: "maya@example.com", skill: 5 },
      { name: "Nate Brooks", email: "nate@example.com", skill: 2 },
    ],
  },
  {
    name: "Bayview Smashers",
    admin: { name: "Noah Kim", email: "noah@example.com", skill: 4 },
    members: [
      { name: "Priya Rao", email: "priya@example.com", skill: 5 },
      { name: "Quinn Ortiz", email: "quinn@example.com", skill: 2 },
      { name: "Rhea Wilson", email: "rhea@example.com", skill: 3 },
      { name: "Samir Khan", email: "samir@example.com", skill: 1 },
      { name: "Talia Green", email: "talia@example.com", skill: 4 },
      { name: "Uma Chen", email: "uma@example.com", skill: 2 },
      { name: "Victor Hall", email: "victor@example.com", skill: 3 },
      {
        name: "Wren Taylor",
        email: "wren@example.com",
        skill: 1,
        includeInDoubles: false,
      },
    ],
  },
];

async function ensureUser(member: SeedMember) {
  const existing = await prisma.user.findUnique({
    where: { email: member.email },
  });
  return existing ?? signUp({ ...member, password: PASSWORD });
}

async function ensureActiveMembership(input: {
  userId: string;
  clubId: string;
  skill: number;
  isAdmin?: boolean;
}) {
  const existing = await prisma.membership.findUnique({
    where: { userId_clubId: { userId: input.userId, clubId: input.clubId } },
  });

  if (!existing) {
    const membership = await prisma.membership.create({
      data: {
        userId: input.userId,
        clubId: input.clubId,
        role: input.isAdmin ? "ADMIN" : "MEMBER",
        status: "PENDING",
      },
    });
    return submitSkillLevel({
      membershipId: membership.id,
      userId: input.userId,
      skillLevel: input.skill,
    });
  }

  return prisma.membership.update({
    where: { id: existing.id },
    data: {
      role: input.isAdmin ? "ADMIN" : "MEMBER",
      status: "ACTIVE",
      skillLevel: input.skill,
    },
  });
}

async function ensureSeedClub(seedClub: SeedClub) {
  const admin = await ensureUser(seedClub.admin);
  let club = await prisma.club.findFirst({
    where: { name: seedClub.name, deletedAt: null },
  });

  if (!club) {
    const created = await createClub({
      userId: admin.id,
      name: seedClub.name,
    });
    club = created.club;
    await submitSkillLevel({
      membershipId: created.membership.id,
      userId: admin.id,
      skillLevel: seedClub.admin.skill,
    });
  } else {
    await ensureActiveMembership({
      userId: admin.id,
      clubId: club.id,
      skill: seedClub.admin.skill,
      isAdmin: true,
    });
  }

  const members = [
    {
      user: admin,
      membership: await ensureActiveMembership({
        userId: admin.id,
        clubId: club.id,
        skill: seedClub.admin.skill,
        isAdmin: true,
      }),
      seed: seedClub.admin,
    },
  ];

  for (const seedMember of seedClub.members) {
    const user = await ensureUser(seedMember);
    const membership = await ensureActiveMembership({
      userId: user.id,
      clubId: club.id,
      skill: seedMember.skill,
    });
    members.push({ user, membership, seed: seedMember });
  }

  return { club, admin, members };
}

async function ensureTournament(input: {
  clubId: string;
  requestedByUserId: string;
  title: string;
  format: "SINGLES" | "DOUBLES" | "TEAM";
  teamSize?: number;
}) {
  const existing = await prisma.tournament.findFirst({
    where: { clubId: input.clubId, title: input.title },
  });
  return (
    existing ??
    createTournament({
      clubId: input.clubId,
      requestedByUserId: input.requestedByUserId,
      title: input.title,
      format: input.format,
      teamSize: input.teamSize,
    })
  );
}

async function forceEnrollAll(input: {
  tournamentId: string;
  adminUserId: string;
  memberships: Array<{ id: string }>;
}) {
  for (const membership of input.memberships) {
    const existing = await prisma.enrollment.findUnique({
      where: {
        tournamentId_membershipId: {
          tournamentId: input.tournamentId,
          membershipId: membership.id,
        },
      },
    });

    if (existing) {
      if (!existing.enrolledByAdmin) {
        await prisma.enrollment.update({
          where: { id: existing.id },
          data: { enrolledByAdmin: true },
        });
      }
      continue;
    }

    const enrollment = await enrollMember({
      tournamentId: input.tournamentId,
      requestedByUserId: input.adminUserId,
      targetMembershipId: membership.id,
    });
    if (!enrollment.enrolledByAdmin) {
      await prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { enrolledByAdmin: true },
      });
    }
  }
}

/**
 * Gives the social activity surfaces meaningful data immediately after a
 * local seed, while leaving the larger QA tournaments open for manual flows.
 */
async function ensureActivityShowcase(input: {
  clubId: string;
  adminUserId: string;
  memberships: Array<{ id: string }>;
}) {
  const tournament = await ensureTournament({
    clubId: input.clubId,
    requestedByUserId: input.adminUserId,
    title: "Activity Feed Showcase",
    format: "SINGLES",
  });

  await forceEnrollAll({
    tournamentId: tournament.id,
    adminUserId: input.adminUserId,
    memberships: input.memberships.slice(0, 4),
  });

  if (tournament.status === "ENROLLING") {
    await finalizeTournament({
      tournamentId: tournament.id,
      requestedByUserId: input.adminUserId,
    });
  }

  // Complete the two semi-finals and final. Re-running the seed is safe:
  // already-decided matches are skipped and a completed tournament is left
  // unchanged.
  while (true) {
    const match = await prisma.match.findFirst({
      where: {
        tournamentId: tournament.id,
        winnerId: null,
        entrantBId: { not: null },
      },
      orderBy: [{ round: "asc" }, { id: "asc" }],
    });
    if (!match) break;

    await recordMatchResult({
      matchId: match.id,
      userId: input.adminUserId,
      scoreA: 21,
      scoreB: 15,
    });
  }
}

async function main() {
  console.log("Seeding manual-QA clubs and tournaments...\n");

  const [smashville, riverside] = await Promise.all(
    CLUBS.map(ensureSeedClub),
  );

  if (smashville.members.length !== 14 || riverside.members.length !== 9) {
    throw new Error(
      `Expected rosters of 14 and 9, got ${smashville.members.length} and ${riverside.members.length}`,
    );
  }

  const smashvilleDoubles = await ensureTournament({
    clubId: smashville.club.id,
    requestedByUserId: smashville.admin.id,
    title: "Summit Doubles Cup",
    format: "DOUBLES",
  });
  const smashvilleTeams = await ensureTournament({
    clubId: smashville.club.id,
    requestedByUserId: smashville.admin.id,
    title: "Summit Team Challenge",
    format: "TEAM",
    teamSize: 2,
  });
  const riversideDoubles = await ensureTournament({
    clubId: riverside.club.id,
    requestedByUserId: riverside.admin.id,
    title: "Bayview Doubles Cup",
    format: "DOUBLES",
  });
  const riversideTeams = await ensureTournament({
    clubId: riverside.club.id,
    requestedByUserId: riverside.admin.id,
    title: "Bayview Team Challenge",
    format: "TEAM",
    teamSize: 3,
  });

  await forceEnrollAll({
    tournamentId: smashvilleDoubles.id,
    adminUserId: smashville.admin.id,
    memberships: smashville.members.map(({ membership }) => membership),
  });
  await forceEnrollAll({
    tournamentId: smashvilleTeams.id,
    adminUserId: smashville.admin.id,
    memberships: smashville.members.map(({ membership }) => membership),
  });

  const riversideDoublesMembers = riverside.members.filter(
    ({ seed }) => seed.includeInDoubles !== false,
  );
  await forceEnrollAll({
    tournamentId: riversideDoubles.id,
    adminUserId: riverside.admin.id,
    memberships: riversideDoublesMembers.map(({ membership }) => membership),
  });
  await forceEnrollAll({
    tournamentId: riversideTeams.id,
    adminUserId: riverside.admin.id,
    memberships: riverside.members.map(({ membership }) => membership),
  });

  await ensureActivityShowcase({
    clubId: smashville.club.id,
    adminUserId: smashville.admin.id,
    memberships: smashville.members.map(({ membership }) => membership),
  });

  console.log("Done.\n");
  console.log(`All accounts use password: ${PASSWORD}`);
  console.log(
    `Summit Shuttle Club: ${smashville.members.length} members, 14 doubles + 14 team enrollments`,
  );
  console.log(
    `Bayview Smashers: ${riverside.members.length} members, 8 doubles + 9 team enrollments`,
  );
  console.log(
    "Activity Feed Showcase: completed singles bracket with match and tournament activity.",
  );
  console.log("Tournaments remain ENROLLING for manual pairing/finalization QA.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
