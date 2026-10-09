import { prisma } from "@/lib/prisma";
import { TournamentStatus } from "@/generated/prisma/enums";

export type MemberEnrollmentInfo = {
  tournamentId: string;
  title: string;
  status: string;
  /** True when the draw/teams were already generated (tournament went live). */
  drawGenerated: boolean;
};

/**
 * A member's enrollments in tournaments that are still relevant to skill
 * management: ACTIVE (draw already generated — club-skill changes cannot
 * alter its seeds/teams) and ENROLLING/PAUSED (no draw yet — the next draw
 * will use the updated club skill). Completed and cancelled tournaments are
 * historical and never shown.
 */
export async function getActiveEnrollmentsForMembers(
  membershipIds: string[],
): Promise<Map<string, MemberEnrollmentInfo[]>> {
  if (membershipIds.length === 0) return new Map();

  const enrollments = await prisma.enrollment.findMany({
    where: {
      membershipId: { in: membershipIds },
      tournament: {
        status: {
          in: [
            TournamentStatus.ENROLLING,
            TournamentStatus.ACTIVE,
            TournamentStatus.PAUSED,
          ],
        },
      },
    },
    include: {
      tournament: { select: { id: true, title: true, status: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const byMembership = new Map<string, MemberEnrollmentInfo[]>();
  for (const enrollment of enrollments) {
    const list = byMembership.get(enrollment.membershipId) ?? [];
    list.push({
      tournamentId: enrollment.tournament.id,
      title: enrollment.tournament.title,
      status: enrollment.tournament.status,
      drawGenerated: enrollment.tournament.status === TournamentStatus.ACTIVE,
    });
    byMembership.set(enrollment.membershipId, list);
  }
  return byMembership;
}
