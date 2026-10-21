/**
 * One-off dummy-data seeder for manual QA. Run with:
 *   npx tsx scripts/seed-16-players.ts
 *
 * Creates a single club with 16 players (1 admin + 15 members), then
 * starts two tournaments off the same roster:
 *   - DOUBLES (16 players -> 8 pairs)
 *   - TEAM, teamSize 4 (16 players -> 4 teams of 4)
 * Not part of the app or test suite — safe to delete after use.
 */
import { signUp } from "../src/server/auth/authService";
import { createClub, joinClub } from "../src/server/clubs/clubService";
import { submitSkillLevel } from "../src/server/onboarding/onboardingService";
import { createTournament } from "../src/server/tournaments/tournamentService";
import { assertLocalOrExplicitRemote } from "../src/lib/dbSafety";

assertLocalOrExplicitRemote(process.env.DATABASE_URL, "db:seed:16");

const PASSWORD = "password123";

async function signUpMember(name: string, email: string) {
  return signUp({ name, email, password: PASSWORD });
}

async function main() {
  console.log("Seeding 16-player club...\n");

  const admin = await signUpMember("Avery Stone", "avery@example.com");
  const { club, membership: adminMembership } = await createClub({
    userId: admin.id,
    name: "Smashers United",
  });
  await submitSkillLevel({
    membershipId: adminMembership.id,
    userId: admin.id,
    skillLevel: 5,
  });

  const members = [
    { name: "Blake Ramirez", email: "blake@example.com", skill: 5 },
    { name: "Casey Nguyen", email: "casey@example.com", skill: 5 },
    { name: "Drew Okafor", email: "drew@example.com", skill: 4 },
    { name: "Emerson Lee", email: "emerson@example.com", skill: 4 },
    { name: "Frankie Silva", email: "frankie@example.com", skill: 4 },
    { name: "Gray Whitfield", email: "gray@example.com", skill: 4 },
    { name: "Harper Osei", email: "harper@example.com", skill: 3 },
    { name: "Indie Kowalski", email: "indie@example.com", skill: 3 },
    { name: "Jules Bianchi", email: "jules@example.com", skill: 3 },
    { name: "Kai Fujimoto", email: "kai@example.com", skill: 3 },
    { name: "Lane Petrov", email: "lane@example.com", skill: 2 },
    { name: "Micah Alonso", email: "micah@example.com", skill: 2 },
    { name: "Nico Bergstrom", email: "nico@example.com", skill: 2 },
    { name: "Oakley Dunn", email: "oakley@example.com", skill: 1 },
    { name: "Parker Ibe", email: "parker@example.com", skill: 1 },
  ];

  for (const m of members) {
    const user = await signUpMember(m.name, m.email);
    const membership = await joinClub({ userId: user.id, inviteCode: club.inviteCode });
    await submitSkillLevel({ membershipId: membership.id, userId: user.id, skillLevel: m.skill });
  }

  await createTournament({
    clubId: club.id,
    format: "DOUBLES",
    requestedByUserId: admin.id,
  });

  await createTournament({
    clubId: club.id,
    format: "TEAM",
    teamSize: 4,
    requestedByUserId: admin.id,
  });

  console.log("Done.\n");
  console.log("All accounts use password:", PASSWORD, "\n");
  console.log(`Smashers United — invite code ${club.inviteCode}`);
  console.log("  admin:", admin.email);
  console.log("  members:", members.map((m) => m.email).join(", "));
  console.log("\nTournaments created: DOUBLES, TEAM (teamSize 4)");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
