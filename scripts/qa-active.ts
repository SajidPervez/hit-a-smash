/** One-off QA helper: show avery activeClubId. Delete after use. */
import { prisma } from "@/lib/prisma";
async function main() {
  const avery = await prisma.user.findFirstOrThrow({ where: { email: "avery@example.com" }, select: { id: true, activeClubId: true } });
  const club = avery.activeClubId ? await prisma.club.findUnique({ where: { id: avery.activeClubId }, select: { name: true } }) : null;
  console.log("activeClubId:", avery.activeClubId, "->", club?.name ?? "null");
  await prisma.$disconnect();
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
