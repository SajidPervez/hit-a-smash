import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  MatchStage,
  MembershipStatus,
  TournamentStatus,
  TournamentStructure,
} from "@/generated/prisma/enums";
import { roundLabel } from "@/lib/rounds";
import { currentDraftDraw } from "@/lib/draftDraw";
import {
  buildDraftDrawEmail,
  buildMatchResultEmail,
  buildMatchScheduleEmail,
  isEmailDeliveryConfigured,
  notifyInBackground,
  sendEmails,
  type EmailMessage,
  type ScheduledMatchLine,
} from "@/server/email/emailService";
import { formatTournamentStartDate } from "./tournamentNotifications";

/**
 * Player emails around a tournament's matches:
 * - the draw is made (everyone enrolled gets their matches + the start date),
 * - a later round or the knockout bracket is generated (only the players in
 *   the new matches),
 * - a match result is recorded or corrected (only the players in that match).
 *
 * The schedule* functions are what the services call, after their transaction
 * has committed; they re-read the database when the email is built, so what
 * is sent always reflects committed state. Everything is best-effort: delivery
 * being unconfigured or failing never breaks the action that triggered it.
 */

export type MatchResultKind = "recorded" | "corrected" | "forfeit";

type Person = {
  membershipId: string;
  name: string;
  email: string;
  active: boolean;
};

const personInclude = {
  membership: {
    select: {
      id: true,
      status: true,
      user: { select: { name: true, email: true } },
    },
  },
} as const;

const matchInclude = {
  entrantA: { include: { members: { include: personInclude } } },
  entrantB: { include: { members: { include: personInclude } } },
  lineups: { include: personInclude },
  games: { orderBy: { gameNumber: "asc" } },
} as const;

/**
 * Origin used for every link in these emails. Emails go to people other than
 * whoever triggered the action, so the origin must not come from request
 * headers in production (a forged Host/X-Forwarded-Host would plant its own
 * links in everyone's inbox). It comes from configuration instead:
 * APP_URL / NEXT_PUBLIC_APP_URL, or the Vercel system variables. Returns
 * null — and the email is skipped — when none is set in production.
 */
export async function trustedAppOrigin(): Promise<string | null> {
  const configured = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return withScheme(configured);
  if (
    process.env.VERCEL_ENV === "production" &&
    process.env.VERCEL_PROJECT_PRODUCTION_URL
  ) {
    return withScheme(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  }
  if (process.env.VERCEL_URL) return withScheme(process.env.VERCEL_URL);
  if (process.env.NODE_ENV === "production") return null;

  // Local dev: the request's own host is fine, nobody else receives the mail.
  try {
    const requestHeaders = await headers();
    const host = requestHeaders.get("host");
    if (host) {
      const proto = requestHeaders.get("x-forwarded-proto") ?? "http";
      return `${proto}://${host}`;
    }
  } catch {
    // Outside a request scope (tests, scripts).
  }
  return "http://localhost:3000";
}

function withScheme(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  return /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
}

type Links = {
  tournament: string;
  bracket: string;
  myMatches: string;
  match: (matchId: string) => string;
};

function linksFor(
  origin: string,
  clubId: string,
  tournamentId: string,
): Links {
  const tournament = `${origin}/clubs/${clubId}/tournaments/${tournamentId}`;
  return {
    tournament,
    bracket: `${tournament}/bracket`,
    myMatches: `${origin}/matches?clubId=${encodeURIComponent(clubId)}&tournamentId=${encodeURIComponent(tournamentId)}`,
    match: (matchId) => `${tournament}/matches/${matchId}/live`,
  };
}

type LoadedMatch = {
  id: string;
  round: number;
  stage: MatchStage | null;
  entrantAId: string;
  entrantBId: string | null;
  entrantA: { name: string | null; members: MemberRow[] };
  entrantB: { name: string | null; members: MemberRow[] } | null;
  lineups: LineupRow[];
};
type MemberRow = {
  membershipId: string;
  membership: {
    id: string;
    status: MembershipStatus;
    user: { name: string; email: string };
  };
};
type LineupRow = MemberRow & { entrantId: string };

function toPerson(row: MemberRow): Person {
  return {
    membershipId: row.membershipId,
    name: row.membership.user.name,
    email: row.membership.user.email,
    active: row.membership.status === MembershipStatus.ACTIVE,
  };
}

/** Who actually plays for a side: the recorded lineup, else the whole entrant. */
function sidePlayers(match: LoadedMatch, side: "A" | "B"): Person[] {
  const entrantId = side === "A" ? match.entrantAId : match.entrantBId;
  const entrant = side === "A" ? match.entrantA : match.entrantB;
  if (!entrantId || !entrant) return [];
  const fielded = match.lineups.filter((row) => row.entrantId === entrantId);
  return (fielded.length > 0 ? fielded : entrant.members).map(toPerson);
}

function names(people: Person[]): string {
  return people.map((p) => p.name).join(" & ");
}

/** "Net Ninjas (Alex & Jo)" for a named team, otherwise just "Alex & Jo". */
function sideLabel(people: Person[], teamName: string | null | undefined): string {
  return teamName ? `${teamName} (${names(people)})` : names(people);
}

/** Stage + round, named the way the bracket names it. */
async function roundNames(
  tournamentId: string,
  structure: TournamentStructure,
): Promise<(match: { round: number; stage: MatchStage | null }) => string> {
  const all = await prisma.match.findMany({
    where: { tournamentId },
    select: { round: true, stage: true },
  });
  const counts = new Map<string, number>();
  for (const m of all) {
    const key = `${m.stage}:${m.round}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (match) => {
    if (match.stage === MatchStage.GROUP) return `Group round ${match.round}`;
    const count = counts.get(`${match.stage}:${match.round}`) ?? 1;
    if (
      structure === TournamentStructure.GROUP_KNOCKOUT ||
      structure === TournamentStructure.SINGLE_ELIMINATION
    ) {
      return roundLabel(count);
    }
    return `Round ${match.round}`;
  };
}

/** The lines for one player, across the given matches. */
function matchLinesFor(
  membershipId: string,
  matches: LoadedMatch[],
  label: (match: { round: number; stage: MatchStage | null }) => string,
  links: Links,
): ScheduledMatchLine[] {
  const lines: ScheduledMatchLine[] = [];
  for (const match of matches) {
    const sideA = sidePlayers(match, "A");
    const sideB = sidePlayers(match, "B");
    const mine = sideA.some((p) => p.membershipId === membershipId)
      ? sideA
      : sideB.some((p) => p.membershipId === membershipId)
        ? sideB
        : null;
    if (!mine) continue;
    const theirs = mine === sideA ? sideB : sideA;
    const theirTeamName = mine === sideA ? match.entrantB?.name : match.entrantA.name;
    const partners = mine.filter((p) => p.membershipId !== membershipId);
    lines.push({
      label: label(match),
      detail:
        theirs.length === 0
          ? "Bye — you go straight through"
          : `${partners.length > 0 ? `with ${names(partners)} ` : ""}vs ${sideLabel(theirs, theirTeamName)}`,
      url: links.match(match.id),
    });
  }
  return lines;
}

/**
 * The draw has been made: tell every enrolled player which matches are
 * theirs, with the start date when one is set.
 */
export async function notifyTournamentStarted(input: {
  tournamentId: string;
  origin: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
    include: {
      club: { select: { name: true } },
      enrollments: { include: personInclude },
    },
  });
  if (
    !tournament ||
    tournament.status === TournamentStatus.ENROLLING ||
    tournament.status === TournamentStatus.CANCELLED
  ) {
    return;
  }
  const matches = await prisma.match.findMany({
    where: { tournamentId: tournament.id },
    include: matchInclude,
    orderBy: [{ round: "asc" }, { id: "asc" }],
  });
  if (matches.length === 0) return;

  const links = linksFor(input.origin, tournament.clubId, tournament.id);
  const label = await roundNames(tournament.id, tournament.structure);
  const startsAtLabel = tournament.startsAt
    ? formatTournamentStartDate(tournament.startsAt)
    : null;
  const laterRoundsNote =
    tournament.structure === TournamentStructure.SINGLE_ELIMINATION
      ? "Later rounds are drawn as results come in — you'll get another email when yours is set."
      : null;

  const emails: EmailMessage[] = [];
  for (const enrollment of tournament.enrollments) {
    const person = toPerson({
      membershipId: enrollment.membershipId,
      membership: enrollment.membership,
    });
    if (!person.active) continue;

    const lines = matchLinesFor(person.membershipId, matches, label, links);
    const isReserve = tournament.reserveMembershipId === person.membershipId;
    const note =
      lines.length > 0
        ? laterRoundsNote
        : isReserve
          ? "You're the reserve: you're not on a team yet, but an admin can bring you in for a match."
          : "You're not in this draw, so you have no matches to play.";

    emails.push(
      buildMatchScheduleEmail({
        to: person.email,
        subject: startsAtLabel
          ? `${tournament.title} starts ${startsAtLabel}: your matches`
          : `${tournament.title}: the draw is set`,
        clubName: tournament.club.name,
        tournamentTitle: tournament.title,
        heading: "The draw is set.",
        startsAtLabel,
        matches: lines,
        note,
        tournamentUrl: links.tournament,
        bracketUrl: links.bracket,
        myMatchesUrl: links.myMatches,
      }),
    );
  }
  await sendEmails(emails);
}

/**
 * A later round or the knockout bracket was generated: email only the players
 * in those new matches.
 */
export async function notifyRoundGenerated(input: {
  matchIds: string[];
  origin: string;
}) {
  if (input.matchIds.length === 0) return;
  const matches = await prisma.match.findMany({
    where: { id: { in: input.matchIds } },
    include: matchInclude,
    orderBy: { id: "asc" },
  });
  if (matches.length === 0) return;

  const tournament = await prisma.tournament.findUnique({
    where: { id: matches[0].tournamentId },
    include: { club: { select: { name: true } } },
  });
  if (!tournament || tournament.status === TournamentStatus.CANCELLED) return;

  const links = linksFor(input.origin, tournament.clubId, tournament.id);
  const label = await roundNames(tournament.id, tournament.structure);

  const people = new Map<string, Person>();
  for (const match of matches) {
    for (const person of [
      ...sidePlayers(match, "A"),
      ...sidePlayers(match, "B"),
    ]) {
      if (person.active) people.set(person.membershipId, person);
    }
  }

  const emails: EmailMessage[] = [];
  for (const person of people.values()) {
    const lines = matchLinesFor(person.membershipId, matches, label, links);
    if (lines.length === 0) continue;
    emails.push(
      buildMatchScheduleEmail({
        to: person.email,
        subject: `${tournament.title}: your ${lines[0].label} match`,
        clubName: tournament.club.name,
        tournamentTitle: tournament.title,
        heading: `${lines[0].label} has been drawn.`,
        matches: lines,
        tournamentUrl: links.tournament,
        bracketUrl: links.bracket,
        myMatchesUrl: links.myMatches,
      }),
    );
  }
  await sendEmails(emails);
}

/**
 * A match result was recorded or corrected: email the players in that match
 * (and nobody else) with the score and a link to it.
 */
export async function notifyMatchResult(input: {
  matchId: string;
  kind: MatchResultKind;
  forfeitingEntrantId?: string;
  origin: string;
}) {
  const match = await prisma.match.findUnique({
    where: { id: input.matchId },
    include: {
      ...matchInclude,
      tournament: { include: { club: { select: { name: true } } } },
    },
  });
  // Undecided (e.g. the write was rolled back or reopened) → nothing to say.
  if (!match || !match.winnerId || !match.entrantBId) return;

  const { tournament } = match;
  const links = linksFor(input.origin, tournament.clubId, tournament.id);
  const label = (await roundNames(tournament.id, tournament.structure))(match);
  const sideA = sidePlayers(match, "A");
  const sideB = sidePlayers(match, "B");

  const emails: EmailMessage[] = [];
  for (const [side, mine, theirs] of [
    ["A", sideA, sideB],
    ["B", sideB, sideA],
  ] as const) {
    const myEntrantId = side === "A" ? match.entrantAId : match.entrantBId;
    const won = match.winnerId === myEntrantId;

    // Score from this player's point of view: their side first.
    const mineFirst = (a: number, b: number) =>
      side === "A" ? `${a}–${b}` : `${b}–${a}`;
    const score =
      match.games.length > 0
        ? match.games.map((g) => mineFirst(g.scoreA, g.scoreB)).join(", ")
        : match.scoreA !== null && match.scoreB !== null
          ? mineFirst(match.scoreA, match.scoreB)
          : null;

    const forfeited =
      input.kind === "forfeit" && input.forfeitingEntrantId === myEntrantId;
    const outcome =
      input.kind === "forfeit"
        ? won
          ? "You won — your opponent forfeited."
          : forfeited
            ? "This match was recorded as a forfeit: you lost."
            : "You lost."
        : won
          ? "You won!"
          : "You lost.";
    const headline =
      input.kind === "corrected" ? `Result corrected: ${outcome}` : outcome;

    for (const person of mine) {
      if (!person.active) continue;
      emails.push(
        buildMatchResultEmail({
          to: person.email,
          subject:
            input.kind === "corrected"
              ? `${tournament.title}: ${label} result corrected`
              : `${tournament.title}: ${label} result`,
          clubName: tournament.club.name,
          tournamentTitle: tournament.title,
          headline,
          details: [
            `${label}: ${sideLabel(mine, side === "A" ? match.entrantA.name : match.entrantB?.name)} vs ${sideLabel(theirs, side === "A" ? match.entrantB?.name : match.entrantA.name)}`,
            ...(score ? [`Score (you first): ${score}`] : []),
          ],
          matchUrl: links.match(match.id),
          bracketUrl: links.bracket,
        }),
      );
    }
  }
  await sendEmails(emails);
}

/**
 * A draft draw was published: tell every enrolled player where they stand in
 * it (teammate, trio, or reserve) with a link to the tournament page.
 */
export async function notifyDraftDrawPublished(input: {
  tournamentId: string;
  origin: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
    include: {
      club: { select: { name: true } },
      enrollments: { include: personInclude },
    },
  });
  if (!tournament || tournament.status !== TournamentStatus.ENROLLING) return;
  const draft = currentDraftDraw(
    tournament.draftDraw,
    tournament.enrollments.map((e) => e.membershipId),
  );
  // Withdrawn or stale again before the email went out.
  if (!draft) return;

  const nameById = new Map(
    tournament.enrollments.map((e) => [
      e.membershipId,
      e.membership.user.name,
    ]),
  );
  const url = linksFor(
    input.origin,
    tournament.clubId,
    tournament.id,
  ).tournament;

  const emails: EmailMessage[] = [];
  for (const enrollment of tournament.enrollments) {
    const person = toPerson({
      membershipId: enrollment.membershipId,
      membership: enrollment.membership,
    });
    if (!person.active) continue;

    const group = draft.groups.find((g) => g.includes(person.membershipId));
    const others = (group ?? [])
      .filter((id) => id !== person.membershipId)
      .map((id) => nameById.get(id) ?? "a teammate");
    const yourPlace = group
      ? others.length > 0
        ? `In this draft you're paired with ${others.join(" & ")}.`
        : "In this draft you're playing on your own."
      : draft.reserveMembershipId === person.membershipId
        ? "In this draft you're the reserve."
        : "You're not in this draft.";

    emails.push(
      buildDraftDrawEmail({
        to: person.email,
        clubName: tournament.club.name,
        tournamentTitle: tournament.title,
        yourPlace,
        tournamentUrl: url,
      }),
    );
  }
  await sendEmails(emails);
}

/**
 * Runs `work` in the background with the origin resolved up front. Resolves
 * to whether anything was scheduled (false when delivery or the trusted
 * origin isn't configured).
 */
async function schedule(
  work: (origin: string) => Promise<void>,
): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;
  const origin = await trustedAppOrigin();
  if (!origin) {
    console.warn(
      "[email] APP_URL is not set — skipped match notification (links need a trusted origin)",
    );
    return false;
  }
  notifyInBackground(async () => {
    try {
      await work(origin);
    } catch (err) {
      console.error("[email] match notification failed:", err);
    }
  });
  return true;
}

/** Call after the finalize transaction has committed. */
export function scheduleTournamentStartedNotice(tournamentId: string) {
  return schedule((origin) => notifyTournamentStarted({ tournamentId, origin }));
}

/** Call after the transaction that generated these matches has committed. */
export function scheduleRoundGeneratedNotice(matchIds: string[]) {
  if (matchIds.length === 0) return Promise.resolve(false);
  return schedule((origin) => notifyRoundGenerated({ matchIds, origin }));
}

/** Resolves to true when the email was scheduled (so the caller can record it). */
export function scheduleDraftDrawNotice(tournamentId: string) {
  return schedule((origin) =>
    notifyDraftDrawPublished({ tournamentId, origin }),
  );
}

/** Call after the transaction that decided or corrected the match has committed. */
export function scheduleMatchResultNotice(
  matchId: string,
  kind: MatchResultKind,
  forfeitingEntrantId?: string,
) {
  return schedule((origin) =>
    notifyMatchResult({ matchId, kind, forfeitingEntrantId, origin }),
  );
}
