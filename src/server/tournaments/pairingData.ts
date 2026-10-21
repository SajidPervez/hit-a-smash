import { prisma } from "@/lib/prisma";
import { MembershipStatus, TournamentStatus } from "@/generated/prisma/enums";
import { pairKey, type PairingPlayer } from "./balancedPairing";
import { computeSkillScores, type SkillInput } from "./skillScore";
import type { PairingConfig } from "./pairingConfig";

export type PairingData = {
  /** Effective skill + confidence for each enrolled member. */
  players: Map<string, PairingPlayer & { skillLevel: number }>;
  /** How many confirmed past tournaments each pair has partnered in. */
  history: Map<string, number>;
  /** How many past tournaments each member has sat out as the reserve. */
  reserveCounts: Map<string, number>;
};

/**
 * Loads everything the balanced pairing needs for one tournament's roster:
 * effective skills (self-rating + peer ratings + admin override, scored
 * against the whole club), partner history from confirmed entrants of other
 * tournaments, and past reserve assignments. Read-only.
 */
export async function loadPairingData(input: {
  tournamentId: string;
  clubId: string;
  enrolledMembershipIds: string[];
  config?: Partial<PairingConfig>;
}): Promise<PairingData> {
  const memberships = await prisma.membership.findMany({
    where: {
      clubId: input.clubId,
      OR: [
        { status: MembershipStatus.ACTIVE },
        { id: { in: input.enrolledMembershipIds } },
      ],
    },
    include: {
      skillRatingsReceived: {
        select: { value: true, ratedByMembershipId: true },
      },
    },
  });

  const skillInputs: SkillInput[] = memberships.map((m) => ({
    id: m.id,
    // Members who predate self-assessments only have the stored level.
    selfRating:
      m.selfSkillLevel ??
      (m.skillRatingsReceived.length === 0 ? m.skillLevel : null),
    peerRatings: m.skillRatingsReceived.map((r) => ({
      raterId: r.ratedByMembershipId,
      score: r.value,
    })),
    override: m.skillOverride,
  }));
  const scores = computeSkillScores(skillInputs, input.config);

  const players = new Map<string, PairingPlayer & { skillLevel: number }>();
  for (const m of memberships) {
    if (!input.enrolledMembershipIds.includes(m.id)) continue;
    const score = scores.get(m.id)!;
    players.set(m.id, {
      id: m.id,
      skill: score.skill,
      confidence: score.confidence,
      skillLevel: m.skillLevel ?? Math.round(score.skill),
    });
  }

  const pastEntrants = await prisma.entrant.findMany({
    where: {
      tournament: {
        clubId: input.clubId,
        id: { not: input.tournamentId },
        status: { not: TournamentStatus.CANCELLED },
      },
    },
    select: { members: { select: { membershipId: true } } },
  });
  const history = new Map<string, number>();
  for (const entrant of pastEntrants) {
    const ids = entrant.members.map((m) => m.membershipId);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const key = pairKey(ids[i], ids[j]);
        history.set(key, (history.get(key) ?? 0) + 1);
      }
    }
  }

  const pastReserves = await prisma.tournament.findMany({
    where: {
      clubId: input.clubId,
      id: { not: input.tournamentId },
      status: { not: TournamentStatus.CANCELLED },
      reserveMembershipId: { not: null },
    },
    select: { reserveMembershipId: true },
  });
  const reserveCounts = new Map<string, number>();
  for (const t of pastReserves) {
    const id = t.reserveMembershipId!;
    reserveCounts.set(id, (reserveCounts.get(id) ?? 0) + 1);
  }

  return { players, history, reserveCounts };
}
