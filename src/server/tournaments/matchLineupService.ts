import { prisma } from "@/lib/prisma";
import {
  MembershipRole,
  MembershipStatus,
  TournamentFormat,
  TournamentStatus,
} from "@/generated/prisma/enums";
import {
  AlreadyDecidedError,
  ForbiddenError,
  MatchNotFoundError,
  TournamentNotActiveError,
} from "./matchService";

export class InvalidLineupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidLineupError";
  }
}

export class NoReserveError extends Error {
  constructor() {
    super("This tournament has no reserve player to substitute in");
    this.name = "NoReserveError";
  }
}

type MatchContext = Awaited<ReturnType<typeof loadMatch>>;

async function loadMatch(matchId: string, requestedByUserId: string) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      tournament: true,
      entrantA: { include: { members: true } },
      entrantB: { include: { members: true } },
      lineups: true,
    },
  });
  if (!match) throw new MatchNotFoundError(matchId);

  const admin = await prisma.membership.findUnique({
    where: {
      userId_clubId: { userId: requestedByUserId, clubId: match.tournament.clubId },
    },
  });
  if (admin?.role !== MembershipRole.ADMIN || admin.status !== MembershipStatus.ACTIVE) {
    throw new ForbiddenError();
  }
  if (match.tournament.status !== TournamentStatus.ACTIVE) {
    throw new TournamentNotActiveError(match.tournamentId);
  }
  if (match.winnerId) throw new AlreadyDecidedError(matchId);
  return match;
}

function entrantOf(match: MatchContext, entrantId: string) {
  if (match.entrantA.id === entrantId) return match.entrantA;
  if (match.entrantB?.id === entrantId) return match.entrantB;
  throw new InvalidLineupError("That entrant isn't playing in this match");
}

/**
 * Admin override of which two members of a rotating trio play a match (the
 * automatic rotation picks one when the match is scheduled). Only before the
 * match has a result.
 */
export async function setTrioLineup(input: {
  matchId: string;
  requestedByUserId: string;
  entrantId: string;
  membershipIds: string[];
}) {
  const match = await loadMatch(input.matchId, input.requestedByUserId);
  const entrant = entrantOf(match, input.entrantId);
  if (
    match.tournament.format !== TournamentFormat.DOUBLES ||
    entrant.members.length !== 3
  ) {
    throw new InvalidLineupError("Only a rotating trio has a per-match lineup");
  }
  const ids = [...new Set(input.membershipIds)];
  const memberIds = new Set(entrant.members.map((m) => m.membershipId));
  if (ids.length !== 2 || !ids.every((id) => memberIds.has(id))) {
    throw new InvalidLineupError(
      "Choose exactly two members of the trio to play",
    );
  }
  // A substitution is recorded against the lineup it replaced; changing the
  // lineup afterwards starts from the admin's explicit choice.
  await prisma.$transaction([
    prisma.matchSubstitution.deleteMany({
      where: { matchId: input.matchId, entrantId: input.entrantId },
    }),
    prisma.matchLineup.deleteMany({
      where: { matchId: input.matchId, entrantId: input.entrantId },
    }),
    prisma.matchLineup.createMany({
      data: ids.map((membershipId) => ({
        matchId: input.matchId,
        entrantId: input.entrantId,
        membershipId,
      })),
    }),
  ]);
  return { matchId: input.matchId, entrantId: input.entrantId, playing: ids };
}

/** Who is currently fielded for an entrant in this match. */
function currentPlayers(match: MatchContext, entrantId: string): string[] {
  const rows = match.lineups
    .filter((row) => row.entrantId === entrantId)
    .map((row) => row.membershipId);
  return rows.length > 0
    ? rows
    : entrantOf(match, entrantId).members.map((m) => m.membershipId);
}

/**
 * Admin substitutes the tournament's reserve for one player of a team in one
 * match (injury, no-show). Recorded against the match; the team's regular
 * members are unchanged for every other match.
 */
export async function substituteReserve(input: {
  matchId: string;
  requestedByUserId: string;
  entrantId: string;
  outMembershipId: string;
}) {
  const match = await loadMatch(input.matchId, input.requestedByUserId);
  const reserveId = match.tournament.reserveMembershipId;
  if (!reserveId) throw new NoReserveError();

  const entrant = entrantOf(match, input.entrantId);
  const players = currentPlayers(match, input.entrantId);
  if (!players.includes(input.outMembershipId)) {
    throw new InvalidLineupError("That player isn't playing for this team in this match");
  }
  if (players.includes(reserveId)) {
    throw new InvalidLineupError("The reserve is already playing for this team");
  }
  const allEntrantMembers = entrant.members.map((m) => m.membershipId);
  if (!allEntrantMembers.includes(input.outMembershipId)) {
    throw new InvalidLineupError("That player isn't on this team");
  }

  const next = players.map((id) => (id === input.outMembershipId ? reserveId : id));
  await prisma.$transaction([
    prisma.matchSubstitution.deleteMany({
      where: { matchId: input.matchId, entrantId: input.entrantId },
    }),
    prisma.matchSubstitution.create({
      data: {
        matchId: input.matchId,
        entrantId: input.entrantId,
        outMembershipId: input.outMembershipId,
        inMembershipId: reserveId,
        adminUserId: input.requestedByUserId,
      },
    }),
    prisma.matchLineup.deleteMany({
      where: { matchId: input.matchId, entrantId: input.entrantId },
    }),
    prisma.matchLineup.createMany({
      data: next.map((membershipId) => ({
        matchId: input.matchId,
        entrantId: input.entrantId,
        membershipId,
      })),
    }),
  ]);
  return { matchId: input.matchId, entrantId: input.entrantId, playing: next };
}

/** Undo a reserve substitution: put the replaced player back for this match. */
export async function revertSubstitution(input: {
  matchId: string;
  requestedByUserId: string;
  entrantId: string;
}) {
  const match = await loadMatch(input.matchId, input.requestedByUserId);
  const substitution = await prisma.matchSubstitution.findUnique({
    where: {
      matchId_entrantId: { matchId: input.matchId, entrantId: input.entrantId },
    },
  });
  if (!substitution) {
    throw new InvalidLineupError("There is no substitution to undo for this team");
  }

  const entrant = entrantOf(match, input.entrantId);
  const isTrio =
    match.tournament.format === TournamentFormat.DOUBLES && entrant.members.length === 3;
  const restored = currentPlayers(match, input.entrantId).map((id) =>
    id === substitution.inMembershipId ? substitution.outMembershipId : id,
  );

  await prisma.$transaction([
    prisma.matchSubstitution.delete({ where: { id: substitution.id } }),
    prisma.matchLineup.deleteMany({
      where: { matchId: input.matchId, entrantId: input.entrantId },
    }),
    // A team that normally has no lineup rows goes back to having none; a
    // trio keeps its two fielded players.
    ...(isTrio
      ? [
          prisma.matchLineup.createMany({
            data: restored.map((membershipId) => ({
              matchId: input.matchId,
              entrantId: input.entrantId,
              membershipId,
            })),
          }),
        ]
      : []),
  ]);
  return { matchId: input.matchId, entrantId: input.entrantId };
}
