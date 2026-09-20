/** One-off QA helper: clear limiter + dump demo IDs. Delete after use. */
import { prisma } from "@/lib/prisma";

async function main() {
  await prisma.authAttemptWindow.deleteMany();
  const club = await prisma.club.findFirst();
  if (!club) throw new Error("no club");
  console.log("clubId:", club.id);
  const memberships = await prisma.membership.findMany({
    where: { status: "ACTIVE" },
    select: { id: true },
  });
  console.log("membershipIds:", memberships.map((m) => m.id).join(","));
  await prisma.$disconnect();
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
