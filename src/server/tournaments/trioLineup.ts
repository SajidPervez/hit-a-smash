import { prisma } from "@/lib/prisma";
import { teamStrength } from "@/lib/pairingBalance";
import { TournamentFormat } from "@/generated/prisma/enums";
import { DEFAULT_PAIRING_CONFIG } from "./pairingConfig";

type TrioMember = { id: string; skill: number };

/**
 * Picks the two members of a rotating trio who play a match. The two with the
 * most sit-outs so far play, so everyone sits out about one match in three.
 * When several members are tied for fewest sit-outs, the pair whose strength
 * is closest to the opponent's is fielded (then the lowest id, so the result
 * is deterministic).
 */
export function chooseTrioLineup(input: {
  members: [TrioMember, TrioMember, TrioMember];
  /** How many of the trio's matches each member has sat out so far. */
  sitOuts: ReadonlyMap<string, number>;
  /** The opponent's team strength, or null if unknown (e.g. a bye). */
  opponentStrength: number | null;
  weightMin?: number;
}): { playing: [string, string]; sitting: string } {
  const weightMin = input.weightMin ?? DEFAULT_PAIRING_CONFIG.STRENGTH_WEIGHT_MIN;
  const count = (m: TrioMember) => input.sitOuts.get(m.id) ?? 0;
  const fewest = Math.min(...input.members.map(count));
  const sitterCandidates = input.members.filter((m) => count(m) === fewest);

  const score = (sitter: TrioMember) => {
    if (input.opponentStrength === null) return 0;
    const playing = input.members.filter((m) => m.id !== sitter.id);
    return Math.abs(
      teamStrength(
        playing.map((m) => m.skill),
        weightMin,
      ) - input.opponentStrength,
    );
  };

  const sitter = [...sitterCandidates].sort(
    (a, b) => score(a) - score(b) || (a.id < b.id ? -1 : 1),
  )[0];
  const playing = input.members
    .filter((m) => m.id !== sitter.id)
    .map((m) => m.id) as [string, string];
  return { playing, sitting: sitter.id };
}

type LineupDb = Pick<
  typeof prisma,
  "entrant" | "matchLineup" | "tournament"
>;

/**
 * Assigns the rotating-trio lineup for freshly created matches. A trio is a
 * 3-member entrant in a DOUBLES tournament (TEAM tournaments legitimately
 * have 3-member entrants whose members all play). Matches are handled in the
 * order given, so sit-outs accumulate across the schedule; matches without an
 * opponent (a bye) get no lineup because nobody plays.
 */
export async function assignTrioLineups(
  db: LineupDb,
  tournamentId: string,
  matches: { id: string; entrantAId: string; entrantBId: string | null }[],
) {
  if (matches.length === 0) return;
  const tournament = await db.tournament.findUnique({
    where: { id: tournamentId },
    select: { format: true },
  });
  if (tournament?.format !== TournamentFormat.DOUBLES) return;

  const entrants = await db.entrant.findMany({
    where: { tournamentId },
    include: {
      members: { include: { membership: { select: { skillLevel: true } } } },
    },
  });
  const trio = entrants.find((e) => e.members.length === 3);
  if (!trio) return;

  const skillOf = (m: (typeof trio.members)[number]) => m.membership.skillLevel ?? 3;
  const trioMembers = trio.members.map((m) => ({
    id: m.membershipId,
    skill: skillOf(m),
  })) as [TrioMember, TrioMember, TrioMember];

  const existing = await db.matchLineup.findMany({
    where: { entrantId: trio.id },
    select: { matchId: true, membershipId: true },
  });
  const matchesPlayed = new Set(existing.map((row) => row.matchId)).size;
  const played = new Map<string, number>();
  for (const row of existing) {
    played.set(row.membershipId, (played.get(row.membershipId) ?? 0) + 1);
  }

  let total = matchesPlayed;
  for (const match of matches) {
    if (match.entrantBId === null) continue;
    if (match.entrantAId !== trio.id && match.entrantBId !== trio.id) continue;

    const opponentId = match.entrantAId === trio.id ? match.entrantBId : match.entrantAId;
    const opponent = entrants.find((e) => e.id === opponentId);
    const opponentStrength = opponent
      ? teamStrength(
          opponent.members.map(skillOf),
          DEFAULT_PAIRING_CONFIG.STRENGTH_WEIGHT_MIN,
        )
      : null;

    const sitOuts = new Map(
      trioMembers.map((m) => [m.id, total - (played.get(m.id) ?? 0)]),
    );
    const { playing } = chooseTrioLineup({
      members: trioMembers,
      sitOuts,
      opponentStrength,
    });
    await db.matchLineup.createMany({
      data: playing.map((membershipId) => ({
        matchId: match.id,
        entrantId: trio.id,
        membershipId,
      })),
    });
    for (const id of playing) played.set(id, (played.get(id) ?? 0) + 1);
    total++;
  }
}
