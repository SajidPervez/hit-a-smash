import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getClubDetail } from "@/server/clubs/clubService";
import { getCourtSchedule } from "@/server/clubs/courtSchedule";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import {
  listClubsForUser,
  requireActiveClubMembership,
  NotAMemberError,
} from "@/server/membership/membershipService";
import {
  getTournamentById,
  listTournamentsForClub,
} from "@/server/tournaments/tournamentService";
import { errorResult, jsonResult, type ToolDef, type ToolResult } from "./types";

/**
 * Read tools for data the web app loads server-side rather than through an API
 * route (club roster, tournament lists, brackets, leaderboard, schedule). The
 * underlying services take no user, so every tool here checks club membership
 * itself before reading anything, and returns an explicit whitelist of fields.
 *
 * A club the person isn't an active member of looks exactly like one that
 * doesn't exist, so ids can't be probed.
 */

const NOT_FOUND = "404: Not found, or you're not an active member of that club";

const clubId = z.string().describe("Club id (see list_clubs)");
const tournamentId = z
  .string()
  .describe("Tournament id (see list_tournaments)");

async function membershipOrNull(userId: string, club: string) {
  try {
    return await requireActiveClubMembership({ userId, clubId: club });
  } catch (err) {
    if (err instanceof NotAMemberError) return null;
    throw err;
  }
}

/** Resolves a tournament and proves the caller is an active member of its club. */
async function tournamentAccess(userId: string, tournament: string) {
  const row = await prisma.tournament.findUnique({
    where: { id: tournament },
    select: { clubId: true },
  });
  if (!row) return null;
  const membership = await membershipOrNull(userId, row.clubId);
  return membership ? { clubId: row.clubId, membership } : null;
}

function tournamentSummary(t: {
  id: string;
  title: string;
  clubId: string;
  format: string;
  teamSize: number | null;
  status: string;
  structure: string;
  knockoutCutoff: number | null;
  bestOf3: boolean;
  knockoutBestOf3: boolean | null;
  startsAt: Date | null;
  matchMinutes: number | null;
  timeZone: string | null;
  createdAt: Date;
}) {
  return {
    id: t.id,
    title: t.title,
    clubId: t.clubId,
    format: t.format,
    teamSize: t.teamSize,
    status: t.status,
    structure: t.structure,
    knockoutCutoff: t.knockoutCutoff,
    bestOf3: t.bestOf3,
    knockoutBestOf3: t.knockoutBestOf3,
    startsAt: t.startsAt,
    matchMinutes: t.matchMinutes,
    timeZone: t.timeZone,
    createdAt: t.createdAt,
  };
}

export const readTools: ToolDef[] = [
  {
    name: "get_me",
    title: "Who am I",
    description:
      "Your account (name, email) and every club you belong to, with your membership id, role and skill in each. Start here: the ids it returns feed the other tools.",
    access: "read",
    input: {},
    run: async (_args, { user }) =>
      jsonResult({
        user: { id: user.id, name: user.name, email: user.email },
        clubs: await listClubsForUser(user.id),
      }),
  },

  {
    name: "get_club",
    title: "Club details and members",
    description:
      "A club's roster (membership ids, names, roles, skill levels) and courts. The invite code and per-member skill breakdown are included only if you're a club admin.",
    access: "read",
    input: { clubId },
    run: async (args, { user }): Promise<ToolResult> => {
      const id = String(args.clubId);
      const me = await membershipOrNull(user.id, id);
      if (!me) return errorResult(NOT_FOUND);
      const club = await getClubDetail(id);
      if (!club) return errorResult(NOT_FOUND);

      const isAdmin = me.role === "ADMIN";
      return jsonResult({
        id: club.id,
        name: club.name,
        ...(isAdmin ? { inviteCode: club.inviteCode } : {}),
        yourMembershipId: me.id,
        yourRole: me.role,
        members: club.memberships
          .filter((m) => m.status !== "REMOVED")
          .map((m) => ({
            membershipId: m.id,
            name: m.name,
            role: m.role,
            status: m.status,
            isYou: m.userId === user.id,
            skillLevel: m.skillLevel,
            ...(isAdmin
              ? {
                  selfSkillLevel: m.selfSkillLevel,
                  skillOverride: m.skillOverride,
                  calculatedSkill: m.calculatedSkill,
                  ratingCount: m.skillRatingCount,
                }
              : {}),
          })),
        courts: club.courts.map((c) => ({ id: c.id, label: c.label })),
      });
    },
  },

  {
    name: "list_tournaments",
    title: "List a club's tournaments",
    description:
      "A club's tournaments — in-progress first, then by recency — with format, status and entrant counts.",
    access: "read",
    input: { clubId },
    run: async (args, { user }): Promise<ToolResult> => {
      const id = String(args.clubId);
      if (!(await membershipOrNull(user.id, id))) return errorResult(NOT_FOUND);
      const tournaments = await listTournamentsForClub(id);
      return jsonResult({
        tournaments: tournaments.map((t) => ({
          ...tournamentSummary(t),
          entrantCount: t._count.entrants,
        })),
      });
    },
  },

  {
    name: "get_tournament",
    title: "Tournament, entrants and matches",
    description:
      "A tournament in full: settings, time-plan sessions, entrants (with members), and every match with its games, scores, winner and court. Match ids from here feed the scoring tools.",
    access: "read",
    input: { tournamentId },
    run: async (args, { user }): Promise<ToolResult> => {
      const id = String(args.tournamentId);
      if (!(await tournamentAccess(user.id, id))) return errorResult(NOT_FOUND);
      const t = await getTournamentById(id);
      if (!t) return errorResult(NOT_FOUND);

      return jsonResult({
        tournament: tournamentSummary(t),
        sessions: t.sessions.map((s) => ({
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
        })),
        entrants: t.entrants.map((e) => ({
          id: e.id,
          name: e.name,
          avgSkill: e.avgSkill,
          members: e.members.map((m) => ({
            membershipId: m.membershipId,
            name: m.name,
            skillLevel: m.skillLevel,
          })),
        })),
        matches: t.matches.map((m) => ({
          id: m.id,
          round: m.round,
          stage: m.stage,
          entrantAId: m.entrantAId,
          entrantBId: m.entrantBId,
          winnerId: m.winnerId,
          scoreA: m.scoreA,
          scoreB: m.scoreB,
          courtId: m.courtId,
          resultRecordedAt: m.resultRecordedAt,
          games: m.games.map((g) => ({
            gameNumber: g.gameNumber,
            scoreA: g.scoreA,
            scoreB: g.scoreB,
            winnerSide: g.winnerSide,
          })),
        })),
      });
    },
  },

  {
    name: "list_my_matches",
    title: "My matches in a club",
    description:
      "Matches you play in, across the club's tournaments, with opponents, scores and court. Use undecidedOnly to see just what's still to play.",
    access: "read",
    input: {
      clubId,
      undecidedOnly: z
        .boolean()
        .optional()
        .describe("Only matches without a winner yet"),
    },
    run: async (args, { user }): Promise<ToolResult> => {
      const id = String(args.clubId);
      const me = await membershipOrNull(user.id, id);
      if (!me) return errorResult(NOT_FOUND);

      const mine = { members: { some: { membershipId: me.id } } };
      const matches = await prisma.match.findMany({
        where: {
          tournament: { clubId: id },
          OR: [{ entrantA: mine }, { entrantB: mine }],
          ...(args.undecidedOnly ? { winnerId: null } : {}),
        },
        include: {
          tournament: { select: { id: true, title: true, status: true } },
          games: { orderBy: { gameNumber: "asc" } },
          court: { select: { id: true, label: true } },
          entrantA: {
            include: { members: { include: { membership: { include: { user: { select: { name: true } } } } } } },
          },
          entrantB: {
            include: { members: { include: { membership: { include: { user: { select: { name: true } } } } } } },
          },
        },
        orderBy: [{ tournament: { createdAt: "desc" } }, { round: "asc" }, { id: "asc" }],
        take: 100,
      });

      const side = (
        e: (typeof matches)[number]["entrantA"] | null,
      ) =>
        e && {
          entrantId: e.id,
          name: e.name,
          players: e.members.map((m) => m.membership.user.name),
        };

      return jsonResult({
        matches: matches.map((m) => ({
          matchId: m.id,
          tournament: m.tournament,
          round: m.round,
          stage: m.stage,
          sideA: side(m.entrantA),
          sideB: side(m.entrantB),
          winnerEntrantId: m.winnerId,
          scoreA: m.scoreA,
          scoreB: m.scoreB,
          court: m.court,
          games: m.games.map((g) => ({
            gameNumber: g.gameNumber,
            scoreA: g.scoreA,
            scoreB: g.scoreB,
          })),
        })),
      });
    },
  },

  {
    name: "get_club_leaderboard",
    title: "Club leaderboard",
    description: "All-time wins, losses and win percentage for every member of the club.",
    access: "read",
    input: { clubId },
    run: async (args, { user }): Promise<ToolResult> => {
      const id = String(args.clubId);
      if (!(await membershipOrNull(user.id, id))) return errorResult(NOT_FOUND);
      return jsonResult({ leaderboard: await getClubLeaderboard(id) });
    },
  },

  {
    name: "get_court_schedule",
    title: "Court schedule",
    description:
      "Each court's queue of undecided matches in play order (on court now, next, later, overdue). Scheduling warnings such as double-bookings are included for club admins.",
    access: "read",
    input: { clubId },
    run: async (args, { user }): Promise<ToolResult> => {
      const id = String(args.clubId);
      const me = await membershipOrNull(user.id, id);
      if (!me) return errorResult(NOT_FOUND);
      const { queues, warnings } = await getCourtSchedule(id);
      return jsonResult({
        queues,
        ...(me.role === "ADMIN" ? { warnings } : {}),
      });
    },
  },
];
