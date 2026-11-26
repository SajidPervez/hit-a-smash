import { z } from "zod";
import { callRoute, type RouteHandler, type RouteSpec } from "../dispatch";
import type { McpScope } from "../scopes";
import type { ToolDef } from "./types";

import * as clubsRoute from "@/app/api/clubs/route";
import * as joinRoute from "@/app/api/clubs/join/route";
import * as onboardingRoute from "@/app/api/onboarding/route";
import * as activityRoute from "@/app/api/clubs/[clubId]/activity/route";
import * as activitySummaryRoute from "@/app/api/clubs/[clubId]/activity/summary/route";
import * as courtsRoute from "@/app/api/clubs/[clubId]/courts/route";
import * as courtRoute from "@/app/api/clubs/[clubId]/courts/[courtId]/route";
import * as clubTournamentsRoute from "@/app/api/clubs/[clubId]/tournaments/route";
import * as tournamentRoute from "@/app/api/tournaments/[tournamentId]/route";
import * as titleRoute from "@/app/api/tournaments/[tournamentId]/title/route";
import * as startDateRoute from "@/app/api/tournaments/[tournamentId]/start-date/route";
import * as scheduleRoute from "@/app/api/tournaments/[tournamentId]/schedule/route";
import * as knockoutFormatRoute from "@/app/api/tournaments/[tournamentId]/knockout-format/route";
import * as oddStrategyRoute from "@/app/api/tournaments/[tournamentId]/odd-strategy/route";
import * as enrollmentsRoute from "@/app/api/tournaments/[tournamentId]/enrollments/route";
import * as enrollmentRoute from "@/app/api/tournaments/[tournamentId]/enrollments/[membershipId]/route";
import * as draftDrawRoute from "@/app/api/tournaments/[tournamentId]/draft-draw/route";
import * as reshuffleRoute from "@/app/api/tournaments/[tournamentId]/reshuffle/route";
import * as finalizeRoute from "@/app/api/tournaments/[tournamentId]/finalize/route";
import * as pauseRoute from "@/app/api/tournaments/[tournamentId]/pause/route";
import * as standingsRoute from "@/app/api/tournaments/[tournamentId]/standings/route";
import * as resultRoute from "@/app/api/matches/[matchId]/result/route";
import * as gamesRoute from "@/app/api/matches/[matchId]/games/route";
import * as gameRoute from "@/app/api/matches/[matchId]/games/[gameNumber]/route";
import * as liveRoute from "@/app/api/matches/[matchId]/live/route";
import * as livePointsRoute from "@/app/api/matches/[matchId]/live/points/route";
import * as forfeitRoute from "@/app/api/matches/[matchId]/forfeit/route";
import * as matchCourtRoute from "@/app/api/matches/[matchId]/court/route";
import * as queueRoute from "@/app/api/matches/[matchId]/queue/route";
import * as lineupRoute from "@/app/api/matches/[matchId]/lineup/route";
import * as substitutionRoute from "@/app/api/matches/[matchId]/substitution/route";
import * as entrantNameRoute from "@/app/api/entrants/[entrantId]/name/route";
import * as skillLevelRoute from "@/app/api/memberships/[membershipId]/skill-level/route";
import * as skillOverrideRoute from "@/app/api/memberships/[membershipId]/skill-override/route";
import * as skillRatingsRoute from "@/app/api/memberships/[membershipId]/skill-ratings/route";
import * as reactionRoute from "@/app/api/activity/[activityId]/reaction/route";
import * as feedbackRoute from "@/app/api/feedback/route";

/**
 * Tools that wrap the app's existing HTTP API routes. Each one calls the real
 * route handler in-process as the signed-in user, so validation, club
 * membership checks and admin-only rules are the routes' own — not a copy.
 *
 * Deliberately NOT exposed to agents:
 *  - sign-in, sign-up, password reset, magic link, logout (they *are* auth);
 *  - account changes (profile email / password) and managing connected agents
 *    (an agent must not be able to disconnect or inspect other agents);
 *  - irreversible or membership-affecting club actions: delete club, leave
 *    club, regenerate invite code, promote or remove a member, cancel a
 *    tournament;
 *  - pure UI state: selected club, setup checklist, tour, "activity seen".
 */

const clubId = z.string().describe("Club id (see list_clubs)");
const tournamentId = z
  .string()
  .describe("Tournament id (see list_tournaments)");
const matchId = z
  .string()
  .describe("Match id (see get_tournament or list_my_matches)");
const membershipId = z
  .string()
  .describe("Membership id — a person's seat in one club, not their user id (see get_club)");
const groupsField = z
  .array(z.array(z.string()))
  .describe(
    "Pairing groups: each inner array is one entrant's membership ids " +
      "(1 for singles, 2 for doubles, teamSize for teams)",
  );
const score = z.number().int().min(0);

type ApiToolInput = {
  name: string;
  title: string;
  description: string;
  access: McpScope;
  input?: z.ZodRawShape;
  method: RouteSpec["method"];
  path: string;
  handler: RouteHandler | undefined;
  query?: readonly string[];
  destructive?: boolean;
  idempotent?: boolean;
};

function api(def: ApiToolInput): ToolDef {
  if (!def.handler) {
    throw new Error(`MCP tool ${def.name}: ${def.method} ${def.path} has no handler`);
  }
  const spec: RouteSpec = {
    method: def.method,
    path: def.path,
    handler: def.handler,
    query: def.query,
  };
  return {
    name: def.name,
    title: def.title,
    description: def.description,
    access: def.access,
    input: def.input ?? {},
    destructive: def.destructive,
    idempotent: def.idempotent,
    run: (args, { user, origin }) => callRoute(user, spec, args, origin),
  };
}

const read = { access: "read" } as const;
const write = { access: "write" } as const;

export const apiTools: ToolDef[] = [
  // --- Reads -------------------------------------------------------------
  api({
    ...read,
    name: "list_clubs",
    title: "List my clubs",
    description:
      "The clubs you belong to, with your membership in each, and which club is your default.",
    method: "GET",
    path: "/api/clubs",
    handler: clubsRoute.GET,
  }),
  api({
    ...read,
    name: "get_club_activity",
    title: "Club activity feed",
    description:
      "Recent activity in a club (matches played, tournaments started or finished, milestones, skill changes), newest first. Page with the returned cursor.",
    input: {
      clubId,
      cursor: z.string().optional().describe("Cursor from the previous page"),
      limit: z.number().int().min(1).max(50).optional(),
      freshOnly: z
        .boolean()
        .optional()
        .describe("Only activity you haven't seen yet"),
    },
    method: "GET",
    path: "/api/clubs/{clubId}/activity",
    query: ["cursor", "limit", "freshOnly"],
    handler: activityRoute.GET,
  }),
  api({
    ...read,
    name: "get_club_activity_summary",
    title: "Club activity summary",
    description: "A short summary of the club's recent activity and what's new for you.",
    input: { clubId },
    method: "GET",
    path: "/api/clubs/{clubId}/activity/summary",
    handler: activitySummaryRoute.GET,
  }),
  api({
    ...read,
    name: "list_courts",
    title: "List courts",
    description: "The courts a club has set up.",
    input: { clubId },
    method: "GET",
    path: "/api/clubs/{clubId}/courts",
    handler: courtsRoute.GET,
  }),
  api({
    ...read,
    name: "list_tournament_enrollments",
    title: "List tournament enrollments",
    description:
      "Who has enrolled in a tournament (names and skill levels). Club members only.",
    input: { tournamentId },
    method: "GET",
    path: "/api/tournaments/{tournamentId}/enrollments",
    handler: enrollmentsRoute.GET,
  }),
  api({
    ...read,
    name: "preview_tournament_pairing",
    title: "Preview pairing (admin)",
    description:
      "Admin only. The pairing the app would produce if the tournament were finalized now, with the roster and any blocking issue (e.g. odd player count). Changes nothing.",
    input: { tournamentId },
    method: "GET",
    path: "/api/tournaments/{tournamentId}/finalize",
    handler: finalizeRoute.GET,
  }),
  api({
    ...read,
    name: "get_group_standings",
    title: "Group-stage standings",
    description:
      "Group-stage standings for a group+knockout tournament. Errors for single-elimination tournaments.",
    input: { tournamentId },
    method: "GET",
    path: "/api/tournaments/{tournamentId}/standings",
    handler: standingsRoute.GET,
  }),
  api({
    ...read,
    name: "get_live_match",
    title: "Live match score",
    description:
      "The live point-by-point state of a match: current score, server side, whether it is decided.",
    input: { matchId },
    method: "GET",
    path: "/api/matches/{matchId}/live",
    handler: liveRoute.GET,
  }),

  // --- Clubs & membership -----------------------------------------------
  api({
    ...write,
    name: "create_club",
    title: "Create a club",
    description: "Create a new club. You become its first admin.",
    input: { name: z.string().min(1).describe("Club name") },
    method: "POST",
    path: "/api/clubs",
    handler: clubsRoute.POST,
  }),
  api({
    ...write,
    name: "join_club",
    title: "Join a club",
    description:
      "Join a club with its invite code. You become a pending member until you submit a skill level (submit_onboarding).",
    input: { inviteCode: z.string().min(1) },
    method: "POST",
    path: "/api/clubs/join",
    handler: joinRoute.POST,
  }),
  api({
    ...write,
    name: "submit_onboarding",
    title: "Complete club onboarding",
    description:
      "Submit your own skill self-assessment (1 = Beginner … 5 = Competitive) to become an active member of a club you just joined.",
    input: {
      membershipId,
      skillLevel: z.number().describe("Your own skill level, 1-5"),
    },
    method: "POST",
    path: "/api/onboarding",
    handler: onboardingRoute.POST,
  }),
  api({
    ...write,
    name: "add_court",
    title: "Add a court (admin)",
    description: "Club admin only. Add a court to the club (e.g. \"Court 1\").",
    input: { clubId, label: z.string().max(40).optional() },
    method: "POST",
    path: "/api/clubs/{clubId}/courts",
    handler: courtsRoute.POST,
  }),
  api({
    ...write,
    name: "remove_court",
    title: "Remove a court (admin)",
    description:
      "Club admin only. Remove a court; matches queued on it lose their court assignment.",
    input: { clubId, courtId: z.string() },
    method: "DELETE",
    path: "/api/clubs/{clubId}/courts/{courtId}",
    handler: courtRoute.DELETE,
    destructive: true,
  }),

  // --- Skill ------------------------------------------------------------
  api({
    ...write,
    name: "set_skill_level",
    title: "Set a skill level",
    description:
      "For your own membership: updates your self-assessment (1-5). For someone else's membership: club admins only — sets the admin override of that member's club skill.",
    input: { membershipId, skillLevel: z.number().int().describe("1-5") },
    method: "PATCH",
    path: "/api/memberships/{membershipId}/skill-level",
    handler: skillLevelRoute.PATCH,
    idempotent: true,
  }),
  api({
    ...write,
    name: "clear_skill_override",
    title: "Clear a skill override (admin)",
    description:
      "Club admin only. Remove the admin override from a member so their calculated skill applies again.",
    input: { membershipId },
    method: "DELETE",
    path: "/api/memberships/{membershipId}/skill-override",
    handler: skillOverrideRoute.DELETE,
    idempotent: true,
  }),
  api({
    ...write,
    name: "rate_member",
    title: "Rate a member's skill",
    description:
      "Submit your private 1-5 rating of another active member of your club. Replaces your previous rating of them; only the average is ever shown.",
    input: { membershipId, skillLevel: z.number().int().describe("1-5") },
    method: "POST",
    path: "/api/memberships/{membershipId}/skill-ratings",
    handler: skillRatingsRoute.POST,
    idempotent: true,
  }),

  // --- Tournament setup (admin) -------------------------------------------
  api({
    ...write,
    name: "create_tournament",
    title: "Create a tournament (admin)",
    description:
      "Club admin only; the club needs at least 4 active members. Opens a tournament for enrollment.",
    input: {
      clubId,
      title: z.string().trim().min(1).max(100).optional(),
      format: z.enum(["SINGLES", "DOUBLES", "TEAM"]),
      teamSize: z.number().int().min(2).optional().describe("Players per team (TEAM format)"),
      structure: z
        .enum(["SINGLE_ELIMINATION", "GROUP_KNOCKOUT"])
        .optional()
        .describe("Defaults to SINGLE_ELIMINATION"),
      knockoutCutoff: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("GROUP_KNOCKOUT: how many top entrants reach the knockout (a power of 2)"),
      bestOf3: z.boolean().optional(),
      knockoutBestOf3: z.boolean().optional(),
    },
    method: "POST",
    path: "/api/clubs/{clubId}/tournaments",
    handler: clubTournamentsRoute.POST,
  }),
  api({
    ...write,
    name: "update_tournament_settings",
    title: "Change tournament settings (admin)",
    description:
      "Club admin only, while the tournament is still enrolling. Replaces the tournament's format and structure settings; send the full set you want.",
    input: {
      tournamentId,
      title: z.string().trim().min(1).max(100).optional(),
      format: z.enum(["SINGLES", "DOUBLES", "TEAM"]),
      teamSize: z.number().int().min(2).optional(),
      structure: z.enum(["SINGLE_ELIMINATION", "GROUP_KNOCKOUT"]).optional(),
      knockoutCutoff: z.number().int().positive().optional(),
      bestOf3: z.boolean().optional(),
      knockoutBestOf3: z.boolean().optional(),
    },
    method: "PATCH",
    path: "/api/tournaments/{tournamentId}",
    handler: tournamentRoute.PATCH,
    idempotent: true,
  }),
  api({
    ...write,
    name: "rename_tournament",
    title: "Rename a tournament (admin)",
    description: "Club admin only. Set the tournament's title.",
    input: { tournamentId, title: z.string().max(500) },
    method: "PATCH",
    path: "/api/tournaments/{tournamentId}/title",
    handler: titleRoute.PATCH,
    idempotent: true,
  }),
  api({
    ...write,
    name: "set_tournament_start_date",
    title: "Set tournament start date (admin)",
    description:
      "Club admin only. Set or clear the start date. A new or changed date emails every active club member.",
    input: {
      tournamentId,
      startsAt: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable()
        .describe("YYYY-MM-DD, or null to clear"),
    },
    method: "PUT",
    path: "/api/tournaments/{tournamentId}/start-date",
    handler: startDateRoute.PUT,
    idempotent: true,
  }),
  api({
    ...write,
    name: "set_tournament_schedule",
    title: "Set tournament time plan (admin)",
    description:
      "Club admin only. Replace the tournament's court-time sessions and average match length, which drive planned match times.",
    input: {
      tournamentId,
      timeZone: z.string().min(1).max(64).nullable().describe("IANA zone, e.g. Asia/Singapore"),
      matchMinutes: z.number().nullable().describe("Average minutes per match"),
      repeatWeekdays: z
        .array(z.number())
        .max(7)
        .nullable()
        .optional()
        .describe("Weekdays (0 = Sunday) that extra projected sessions fall on"),
      sessions: z
        .array(
          z.object({
            date: z.string().describe("YYYY-MM-DD"),
            startTime: z.string().describe("HH:mm, in timeZone"),
            endTime: z.string().describe("HH:mm, in timeZone"),
          }),
        )
        .describe("Blocks of court time"),
    },
    method: "PUT",
    path: "/api/tournaments/{tournamentId}/schedule",
    handler: scheduleRoute.PUT,
    idempotent: true,
  }),
  api({
    ...write,
    name: "set_knockout_best_of_3",
    title: "Set knockout format (admin)",
    description:
      "Club admin only. Choose whether knockout matches are best-of-3 games.",
    input: { tournamentId, knockoutBestOf3: z.boolean() },
    method: "PATCH",
    path: "/api/tournaments/{tournamentId}/knockout-format",
    handler: knockoutFormatRoute.PATCH,
    idempotent: true,
  }),
  api({
    ...write,
    name: "set_odd_player_strategy",
    title: "Set odd-player strategy (admin)",
    description:
      "Club admin only. How an odd number of enrolled players is handled: TRIO (a rotating trio), RESERVE (one sits out as reserve) or WAIT (wait for an even number).",
    input: { tournamentId, strategy: z.enum(["TRIO", "RESERVE", "WAIT"]) },
    method: "PUT",
    path: "/api/tournaments/{tournamentId}/odd-strategy",
    handler: oddStrategyRoute.PUT,
    idempotent: true,
  }),

  // --- Enrollment & draw ----------------------------------------------------
  api({
    ...write,
    name: "enroll_in_tournament",
    title: "Enroll in a tournament",
    description:
      "Enroll yourself while the tournament is enrolling. Club admins can pass a membershipId to enroll another active member.",
    input: {
      tournamentId,
      membershipId: membershipId.optional().describe("Admins only: enroll this member instead of yourself"),
    },
    method: "POST",
    path: "/api/tournaments/{tournamentId}/enrollments",
    handler: enrollmentsRoute.POST,
  }),
  api({
    ...write,
    name: "withdraw_enrollment",
    title: "Withdraw an enrollment",
    description:
      "Remove an enrollment while the tournament is enrolling: yours, or (club admins) anyone's.",
    input: { tournamentId, membershipId },
    method: "DELETE",
    path: "/api/tournaments/{tournamentId}/enrollments/{membershipId}",
    handler: enrollmentRoute.DELETE,
  }),
  api({
    ...write,
    name: "publish_draft_draw",
    title: "Publish a draft draw (admin)",
    description:
      "Club admin only. Show members a draft pairing while the tournament is still enrolling.",
    input: { tournamentId, groups: groupsField },
    method: "PUT",
    path: "/api/tournaments/{tournamentId}/draft-draw",
    handler: draftDrawRoute.PUT,
    idempotent: true,
  }),
  api({
    ...write,
    name: "withdraw_draft_draw",
    title: "Withdraw the draft draw (admin)",
    description: "Club admin only. Take a published draft draw back down.",
    input: { tournamentId },
    method: "DELETE",
    path: "/api/tournaments/{tournamentId}/draft-draw",
    handler: draftDrawRoute.DELETE,
    idempotent: true,
  }),
  api({
    ...write,
    name: "reshuffle_pairing",
    title: "Reshuffle the pairing (admin)",
    description:
      "Club admin only. Ask the balanced-pairing engine for another candidate pairing. Previews only; nothing is confirmed until finalize_tournament.",
    input: {
      tournamentId,
      groups: groupsField,
      lockedPairs: z.array(z.array(z.string())).optional(),
      seed: z.number().int().nonnegative(),
      refill: z.number().int().nonnegative().optional(),
      shownKeys: z.array(z.string()).optional(),
      allowLessBalanced: z.boolean().optional(),
    },
    method: "POST",
    path: "/api/tournaments/{tournamentId}/reshuffle",
    handler: reshuffleRoute.POST,
  }),
  api({
    ...write,
    name: "finalize_tournament",
    title: "Finalize and start a tournament (admin)",
    description:
      "Club admin only. Close enrollment, lock in the pairing (optionally the groups from a preview) and generate the matches. Cannot be undone.",
    input: { tournamentId, groups: groupsField.optional() },
    method: "POST",
    path: "/api/tournaments/{tournamentId}/finalize",
    handler: finalizeRoute.POST,
    destructive: true,
  }),
  api({
    ...write,
    name: "pause_tournament",
    title: "Pause a tournament (admin)",
    description: "Club admin only. Pause an enrolling or active tournament.",
    input: { tournamentId },
    method: "POST",
    path: "/api/tournaments/{tournamentId}/pause",
    handler: pauseRoute.POST,
  }),

  // --- Matches ------------------------------------------------------------
  api({
    ...write,
    name: "record_match_result",
    title: "Record a single-elimination result",
    description:
      "Record the score of a single-elimination match (one game to 21, win by 2, cap 30). Allowed for the match's players and club admins. For group-stage and knockout matches use record_game instead.",
    input: {
      matchId,
      scoreA: score,
      scoreB: score,
      overrideHold: z
        .boolean()
        .optional()
        .describe("Admins only: score a match that is waiting on another of a player's"),
    },
    method: "POST",
    path: "/api/matches/{matchId}/result",
    handler: resultRoute.POST,
  }),
  api({
    ...write,
    name: "correct_match_result",
    title: "Correct a single-elimination result",
    description:
      "Correct an already-decided single-elimination match. Downstream undecided matches are regenerated; blocked if a later match is already decided.",
    input: { matchId, scoreA: score, scoreB: score },
    method: "PATCH",
    path: "/api/matches/{matchId}/result",
    handler: resultRoute.PATCH,
    destructive: true,
  }),
  api({
    ...write,
    name: "record_game",
    title: "Record a game score",
    description:
      "Record the next game of a group-stage or knockout match (best of 3). The match is decided when one side wins enough games.",
    input: {
      matchId,
      scoreA: score,
      scoreB: score,
      overrideHold: z
        .boolean()
        .optional()
        .describe("Admins only: score a match that is waiting on another of a player's"),
    },
    method: "POST",
    path: "/api/matches/{matchId}/games",
    handler: gamesRoute.POST,
  }),
  api({
    ...write,
    name: "correct_game",
    title: "Correct a game score",
    description: "Correct the score of one already-recorded game in a match.",
    input: {
      matchId,
      gameNumber: z.number().int().min(1).max(3).describe("Game number within the match (1, 2 or 3)"),
      scoreA: score,
      scoreB: score,
    },
    method: "PATCH",
    path: "/api/matches/{matchId}/games/{gameNumber}",
    handler: gameRoute.PATCH,
    destructive: true,
  }),
  api({
    ...write,
    name: "award_live_point",
    title: "Award a live point",
    description:
      "Live scoring: give one point to side A or B of a single-elimination match. The match finishes automatically at a valid final score.",
    input: { matchId, side: z.enum(["A", "B"]) },
    method: "POST",
    path: "/api/matches/{matchId}/live/points",
    handler: livePointsRoute.POST,
  }),
  api({
    ...write,
    name: "forfeit_match",
    title: "Record a forfeit",
    description:
      "Group stage only: record that an entrant retired mid-match. The forfeiting entrant takes the loss; completed games still count.",
    input: { matchId, forfeitingEntrantId: z.string() },
    method: "POST",
    path: "/api/matches/{matchId}/forfeit",
    handler: forfeitRoute.POST,
    destructive: true,
  }),
  api({
    ...write,
    name: "assign_match_court",
    title: "Put a match on a court (admin)",
    description:
      "Club admin only. Queue an undecided match on a court, or pass null to take it off its court. Refused if it would double-book a player.",
    input: { matchId, courtId: z.string().nullable() },
    method: "PATCH",
    path: "/api/matches/{matchId}/court",
    handler: matchCourtRoute.PATCH,
    idempotent: true,
  }),
  api({
    ...write,
    name: "move_match_in_queue",
    title: "Move a match in the play order (admin)",
    description:
      "Club admin only. Move an undecided match up or down the club's play order, or to the front (\"next\").",
    input: { matchId, move: z.enum(["up", "down", "next"]) },
    method: "PATCH",
    path: "/api/matches/{matchId}/queue",
    handler: queueRoute.PATCH,
  }),
  api({
    ...write,
    name: "set_match_lineup",
    title: "Set who plays in a match",
    description:
      "For a rotating-trio entrant: choose which two members are fielded in this match.",
    input: {
      matchId,
      entrantId: z.string(),
      membershipIds: z.array(z.string()).length(2).describe("The two fielded members"),
    },
    method: "PUT",
    path: "/api/matches/{matchId}/lineup",
    handler: lineupRoute.PUT,
    idempotent: true,
  }),
  api({
    ...write,
    name: "substitute_reserve",
    title: "Substitute the reserve (admin)",
    description:
      "Club admin only. Swap the tournament's reserve player in for one member of a team for this match.",
    input: { matchId, entrantId: z.string(), outMembershipId: z.string() },
    method: "POST",
    path: "/api/matches/{matchId}/substitution",
    handler: substitutionRoute.POST,
  }),
  api({
    ...write,
    name: "revert_substitution",
    title: "Undo a substitution (admin)",
    description: "Club admin only. Undo the reserve substitution for one team in this match.",
    input: { matchId, entrantId: z.string() },
    method: "DELETE",
    path: "/api/matches/{matchId}/substitution",
    handler: substitutionRoute.DELETE,
  }),
  api({
    ...write,
    name: "rename_entrant",
    title: "Name a team / entrant",
    description:
      "Set or clear an entrant's team name (unique within the tournament, ignoring case). Allowed for its members and club admins.",
    input: { entrantId: z.string(), name: z.string().max(200).nullable() },
    method: "PATCH",
    path: "/api/entrants/{entrantId}/name",
    handler: entrantNameRoute.PATCH,
    idempotent: true,
  }),

  // --- Social ---------------------------------------------------------------
  api({
    ...write,
    name: "react_to_activity",
    title: "React to an activity",
    description:
      "Set, change or (sending the same reaction again) remove your reaction on a club activity item.",
    input: {
      activityId: z.string(),
      type: z.enum(["FIRE", "CLAP", "WOW", "STRONG", "HEART"]),
    },
    method: "POST",
    path: "/api/activity/{activityId}/reaction",
    handler: reactionRoute.POST,
  }),
  api({
    ...write,
    name: "remove_activity_reaction",
    title: "Remove my reaction",
    description: "Remove your reaction from a club activity item.",
    input: { activityId: z.string() },
    method: "DELETE",
    path: "/api/activity/{activityId}/reaction",
    handler: reactionRoute.DELETE,
    idempotent: true,
  }),
  api({
    ...write,
    name: "send_feedback",
    title: "Send feedback to the app team",
    description: "Send a bug report or feature request to the people who run the app.",
    input: {
      type: z.enum(["BUG", "FEATURE", "OTHER"]),
      message: z.string().trim().min(1).max(5000),
    },
    method: "POST",
    path: "/api/feedback",
    handler: feedbackRoute.POST,
  }),
];
