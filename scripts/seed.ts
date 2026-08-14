/**
 * One-off dummy-data seeder for manual QA. Run with:
 *   npx tsx scripts/seed.ts
 * Not part of the app or test suite — safe to delete after use.
 */
import { signUp } from "../src/server/auth/authService";
import { createClub, joinClub } from "../src/server/clubs/clubService";
import { submitSkillLevel } from "../src/server/onboarding/onboardingService";
import { createTournament } from "../src/server/tournaments/tournamentService";

const PASSWORD = "password123";

async function signUpMember(name: string, email: string) {
  return signUp({ name, email, password: PASSWORD });
}

async function main() {
  console.log("Seeding dummy data...\n");

  // --- Club 1: Smashville Badminton (6 members) ---
  const ana = await signUpMember("Ana Ito", "ana@example.com");
  const { club: smashville, membership: anaMembership } = await createClub({
    userId: ana.id,
    name: "Smashville Badminton",
  });
  await submitSkillLevel({ membershipId: anaMembership.id, userId: ana.id, skillLevel: 5 });

  const smashvilleMembers = [
    { name: "Ben Carter", email: "ben@example.com", skill: 4 },
    { name: "Cleo Diaz", email: "cleo@example.com", skill: 4 },
    { name: "Dev Patel", email: "dev@example.com", skill: 3 },
    { name: "Ella Fox", email: "ella@example.com", skill: 2 },
    { name: "Finn Ng", email: "finn@example.com", skill: 1 },
  ];
  for (const m of smashvilleMembers) {
    const user = await signUpMember(m.name, m.email);
    const membership = await joinClub({ userId: user.id, inviteCode: smashville.inviteCode });
    await submitSkillLevel({ membershipId: membership.id, userId: user.id, skillLevel: m.skill });
  }

  await createTournament({
    clubId: smashville.id,
    format: "SINGLES",
    requestedByUserId: ana.id,
  });
  await createTournament({
    clubId: smashville.id,
    format: "DOUBLES",
    requestedByUserId: ana.id,
  });

  // --- Club 2: Riverside Racket Club (4 members, Ana also joins for club-switcher testing) ---
  const noah = await signUpMember("Noah Kim", "noah@example.com");
  const { club: riverside, membership: noahMembership } = await createClub({
    userId: noah.id,
    name: "Riverside Racket Club",
  });
  await submitSkillLevel({ membershipId: noahMembership.id, userId: noah.id, skillLevel: 3 });

  const riversideMembers = [
    { name: "Priya Rao", email: "priya@example.com", skill: 3 },
    { name: "Quinn Ortiz", email: "quinn@example.com", skill: 2 },
  ];
  for (const m of riversideMembers) {
    const user = await signUpMember(m.name, m.email);
    const membership = await joinClub({ userId: user.id, inviteCode: riverside.inviteCode });
    await submitSkillLevel({ membershipId: membership.id, userId: user.id, skillLevel: m.skill });
  }

  const anaAtRiverside = await joinClub({ userId: ana.id, inviteCode: riverside.inviteCode });
  await submitSkillLevel({ membershipId: anaAtRiverside.id, userId: ana.id, skillLevel: 5 });

  await createTournament({
    clubId: riverside.id,
    format: "TEAM",
    teamSize: 2,
    requestedByUserId: noah.id,
  });

  console.log("Done.\n");
  console.log("All accounts use password:", PASSWORD, "\n");
  console.log(`Smashville Badminton — invite code ${smashville.inviteCode}`);
  console.log("  admin: ana@example.com");
  console.log("  members:", smashvilleMembers.map((m) => m.email).join(", "));
  console.log(`\nRiverside Racket Club — invite code ${riverside.inviteCode}`);
  console.log("  admin: noah@example.com");
  console.log(
    "  members:",
    riversideMembers.map((m) => m.email).join(", "),
    "+ ana@example.com (multi-club)",
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
