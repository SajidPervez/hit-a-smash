import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TrophyIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { listEnrollments } from "@/server/tournaments/enrollmentService";
import { getOverallStandings } from "@/server/tournaments/groupMatchService";
import { listCourts } from "@/server/clubs/courtService";
import {
  getCourtSchedule,
  queuePositionLabel,
  queuePositions,
} from "@/server/clubs/courtSchedule";
import { describeHold, getMatchHolds, shortHold } from "@/server/clubs/matchHolds";
import AutoRefresh from "./AutoRefresh";
import CollapsibleCard from "./CollapsibleCard";
import HeldScoreGate from "./HeldScoreGate";
import CourtSchedulePanel from "./CourtSchedulePanel";
import ScheduleConfigForm from "./ScheduleConfigForm";
import { parseWeekdays } from "@/lib/weekdays";
import TournamentPlanSummary from "./TournamentPlanSummary";
import {
  formatPlannedTime,
  getTournamentPlan,
  type TournamentPlan,
} from "@/server/tournaments/tournamentPlan";
import EntrantNameEditor from "./EntrantNameEditor";
import TournamentTitleEditor from "./TournamentTitleEditor";
import KnockoutFormatEditor from "./KnockoutFormatEditor";
import WinnerBadge from "@/components/WinnerBadge";
import { isBestOf3Match } from "@/server/tournaments/matchFormat";
import {
  formatTournamentCompletedDate,
  formatTournamentStartDate,
} from "@/server/tournaments/tournamentNotifications";
import ScoreEntryForm from "./ScoreEntryForm";
import CancelTournamentButton from "./CancelTournamentButton";
import PauseTournamentButton from "./PauseTournamentButton";
import EnrollmentPanel from "./EnrollmentPanel";
import FinalizePanel from "./FinalizePanel";
import DraftDrawCard from "./DraftDrawCard";
import { currentDraftDraw } from "@/lib/draftDraw";
import StandingsTable from "./StandingsTable";
import MatchGamesPanel from "./MatchGamesPanel";
import ForfeitButton from "./ForfeitButton";
import TournamentStartDateForm from "./TournamentStartDateForm";
import MatchCourtSelect from "./MatchCourtSelect";
import MatchLineupControls, { type LineupSide } from "./MatchLineupControls";
import { getPendingBracketRounds } from "./pendingBracketRounds";
import { getRequiredMembersForCutoff } from "@/lib/tournamentCapacity";
import { roundLabel } from "@/lib/rounds";
import {
  assignEntrantBadges,
  entrantTextColor,
  formatEntrantLabel,
} from "@/lib/entrantColors";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import LiveBadge from "@/components/LiveBadge";
import EntrantBadge from "@/components/EntrantBadge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

function StatusBadge({ status }: { status: string }) {
  if (status === "ACTIVE") {
    return <LiveBadge label="LIVE" />;
  }
  if (status === "PAUSED") {
    return (
      <Badge
        variant="outline"
        className="border-gold/40 bg-gold/10 text-gold"
      >
        {status}
      </Badge>
    );
  }
  if (status === "CANCELLED") {
    return <Badge variant="destructive">{status}</Badge>;
  }
  if (status === "COMPLETED") {
    return <Badge variant="secondary">{status}</Badge>;
  }
  return <Badge variant="outline">{status}</Badge>;
}

export default async function TournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ clubId: string; tournamentId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { clubId, tournamentId } = await params;
  const { view } = await searchParams;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const [tournament, club] = await Promise.all([
    getTournamentById(tournamentId),
    getClubDetail(clubId),
  ]);
  if (!tournament || tournament.clubId !== clubId || !club) notFound();

  // Only members see a club's tournament (names, skill levels, draws).
  const viewerMembership = club.memberships.find((m) => m.userId === user.id);
  if (!viewerMembership || viewerMembership.status === "REMOVED") notFound();
  if (viewerMembership.status === "PENDING") {
    redirect(`/onboarding/${viewerMembership.id}`);
  }

  const isAdmin = club.memberships.some(
    (m) =>
      m.userId === user.id &&
      m.role === "ADMIN" &&
      m.status === "ACTIVE",
  );
  const currentMembershipId =
    club.memberships.find((m) => m.userId === user.id)?.id ?? null;

  const enrolledMembers =
    tournament.status === "ENROLLING" ? await listEnrollments(tournamentId) : [];
  const standings =
    tournament.structure === "GROUP_KNOCKOUT" && tournament.status !== "ENROLLING"
      ? await getOverallStandings(tournamentId)
      : [];
  const enrolledIds = new Set(enrolledMembers.map((e) => e.membershipId));
  // Only a draft that still matches the enrolled roster is shown.
  const draftDraw =
    tournament.status === "ENROLLING"
      ? currentDraftDraw(tournament.draftDraw, [...enrolledIds])
      : null;
  const notEnrolledActiveMembers = club.memberships
    .filter((m) => m.status === "ACTIVE" && !enrolledIds.has(m.id))
    .map((m) => ({ membershipId: m.id, name: m.name }));

  const badgesByEntrant = assignEntrantBadges(tournament.entrants);

  // Courts for the assignment UI and the club's court schedule: matches queue
  // on each court in play order, so the first is on court now, the next is
  // next, and so on (across every active tournament in the club).
  const courts = await listCourts(club.id);
  const courtSchedule = await getCourtSchedule(club.id);
  const courtPositions = queuePositions(courtSchedule.queues);
  // Matches waiting on another match of one of their players, and why.
  const matchHolds =
    tournament.status === "ACTIVE" ? await getMatchHolds(club.id) : new Map();
  // The full sentence for a match's own score entry; a few words for court cards.
  const holdReasonByMatchId: Record<string, string> = Object.fromEntries(
    [...matchHolds.entries()].map(([matchId, hold]) => [matchId, describeHold(hold)]),
  );
  const holdHintByMatchId: Record<string, string> = Object.fromEntries(
    [...matchHolds.entries()].map(([matchId, hold]) => [matchId, shortHold(hold)]),
  );
  const courtLabelById = new Map(courts.map((c) => [c.id, c.label]));
  const courtBadgeText = (m: { id: string; courtId: string | null }) => {
    if (!m.courtId) return null;
    const label = courtLabelById.get(m.courtId);
    if (!label) return null;
    const position = courtPositions.get(m.id);
    return position === undefined
      ? label
      : `${label} · ${queuePositionLabel(position)}`;
  };
  const courtOptions = courts.map((c) => ({ id: c.id, label: c.label }));

  // Estimated times, from the court hours the admin set. Only an active
  // tournament is played, so only then is there anything to plan.
  const timePlan: TournamentPlan =
    tournament.status === "ACTIVE"
      ? await getTournamentPlan(tournamentId)
      : { status: "unplanned" };
  const plannedByMatchId = timePlan.status === "planned" ? timePlan.byMatchId : {};
  const planTimeZone = timePlan.status === "unplanned" ? null : timePlan.timeZone;
  const planNowMs = timePlan.status === "planned" ? timePlan.nowMs : undefined;
  const plannedBadgeText = (m: { id: string }) => {
    const planned = plannedByMatchId[m.id];
    if (!planned || !planTimeZone) return null;
    const time = formatPlannedTime(planned.startMs, planTimeZone, planNowMs);
    // Only say which court when the admin hasn't already put it on one.
    return planned.suggestedCourt && planned.courtLabel
      ? `${time} · ${planned.courtLabel} (suggested)`
      : time;
  };

  const entrantName = (entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant
      ? formatEntrantLabel(entrant.members, entrant.name)
      : "Unknown";
  };
  const clubMemberById = new Map(club.memberships.map((m) => [m.id, m]));
  type PageMatch = (typeof tournament.matches)[number];
  /**
   * A match side's label: who actually played when a lineup was set (a trio's
   * two fielded members, a substituted reserve), otherwise the whole entrant.
   */
  const sideName = (m: PageMatch, entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const fielded = m.lineups.filter((l) => l.entrantId === entrantId);
    if (fielded.length === 0) return entrantName(entrantId);
    return formatEntrantLabel(
      fielded.map((l) => {
        const member = clubMemberById.get(l.membershipId);
        return { name: member?.name ?? "Unknown", skillLevel: member?.skillLevel ?? null };
      }),
      tournament.entrants.find((e) => e.id === entrantId)?.name,
    );
  };
  const reservePerson = tournament.reserveMembershipId
    ? {
        id: tournament.reserveMembershipId,
        name: clubMemberById.get(tournament.reserveMembershipId)?.name ?? "Reserve",
      }
    : null;
  /** Admin lineup controls for a match, or null when there's nothing to control. */
  const lineupSides = (m: PageMatch): LineupSide[] =>
    [m.entrantAId, m.entrantBId]
      .filter((id): id is string => id !== null)
      .map((entrantId) => {
        const entrant = tournament.entrants.find((e) => e.id === entrantId)!;
        const isTrio = tournament.format === "DOUBLES" && entrant.members.length === 3;
        const fielded = m.lineups
          .filter((l) => l.entrantId === entrantId)
          .map((l) => l.membershipId);
        return {
          entrantId,
          label: entrantName(entrantId),
          members: entrant.members.map((mem) => ({ id: mem.membershipId, name: mem.name })),
          playingIds:
            fielded.length > 0 ? fielded : entrant.members.map((mem) => mem.membershipId),
          isTrio,
          substitutedOutId:
            m.substitutions.find((sub) => sub.entrantId === entrantId)?.outMembershipId ?? null,
        };
      });
  const showLineupControls = (m: PageMatch) =>
    isAdmin &&
    tournament.status === "ACTIVE" &&
    m.entrantBId !== null &&
    !m.winnerId &&
    (reservePerson !== null || lineupSides(m).some((side) => side.isTrio));
  const entrantBadge = (entrantId: string | null) =>
    entrantId ? badgesByEntrant.get(entrantId) : undefined;

  const isParticipant = (entrantId: string | null) => {
    if (!entrantId) return false;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.some((m) => m.userId === user.id) ?? false;
  };
  const userSideOf = (m: (typeof tournament.matches)[number]) =>
    isParticipant(m.entrantAId) ? "A" : isParticipant(m.entrantBId) ? "B" : null;

  /**
   * The match's allotted time has run out and no score is in. Its players and
   * admins are told it is owed; everyone else just sees it marked overdue.
   */
  const needsScore = (m: PageMatch) =>
    courtPositions.get(m.id) === -1 &&
    !m.winnerId &&
    (isAdmin || isParticipant(m.entrantAId) || isParticipant(m.entrantBId));

  const userIsEntrant = tournament.entrants.some((e) =>
    e.members.some((m) => m.userId === user.id),
  );
  const mode = userIsEntrant && view !== "all" ? "mine" : "all";
  const userEntrant = tournament.entrants.find((e) =>
    e.members.some((m) => m.userId === user.id),
  );
  const canManage =
    isAdmin &&
    (tournament.status === "ENROLLING" ||
      tournament.status === "ACTIVE" ||
      tournament.status === "PAUSED");

  /** Matches of a round that the current view lists. */
  const visibleMatches = (round: number, stage?: "GROUP" | "KNOCKOUT") =>
    tournament.matches.filter(
      (m) =>
        m.round === round &&
        (stage === undefined || m.stage === stage) &&
        (mode === "all" ||
          isParticipant(m.entrantAId) ||
          isParticipant(m.entrantBId)),
    );
  const hasUndecided = (ms: { entrantBId: string | null; winnerId: string | null }[]) =>
    ms.some((m) => m.entrantBId !== null && !m.winnerId);
  /**
   * Which round starts unfolded: the one being played (in "My matches", your
   * next match). Every other round is a click away with its status still
   * visible, so a long tournament isn't a long page. When nothing is left to
   * play, the last round.
   */
  const openRoundsFor = (roundList: number[], stage?: "GROUP" | "KNOCKOUT") => {
    const withMatches = roundList.filter((r) => visibleMatches(r, stage).length > 0);
    const undecided = withMatches.filter((r) => hasUndecided(visibleMatches(r, stage)));
    return new Set(undecided.length > 0 ? undecided.slice(0, 1) : withMatches.slice(-1));
  };
  const playedMeta = (ms: { entrantBId: string | null; winnerId: string | null }[]) => {
    const real = ms.filter((m) => m.entrantBId !== null);
    return real.length > 0
      ? `${real.filter((m) => m.winnerId).length}/${real.length} played`
      : undefined;
  };

  const rounds = [...new Set(tournament.matches.map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  const pendingBracketRounds =
    tournament.structure === "SINGLE_ELIMINATION" &&
    tournament.status !== "ENROLLING"
      ? getPendingBracketRounds(
          tournament.entrants.length,
          rounds,
        )
      : [];
  const groupRounds = [
    ...new Set(
      tournament.matches.filter((m) => m.stage === "GROUP").map((m) => m.round),
    ),
  ].sort((a, b) => a - b);
  const knockoutMatches = tournament.matches.filter((m) => m.stage === "KNOCKOUT");
  const knockoutRounds = [...new Set(knockoutMatches.map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  const finalMatch =
    tournament.structure === "GROUP_KNOCKOUT"
      ? knockoutMatches[knockoutMatches.length - 1]
      : tournament.matches[tournament.matches.length - 1];

  // No completion column: a finished tournament's end is its last recorded
  // result. Tournaments from before resultRecordedAt existed have none, so
  // they simply show no completed date.
  const completedAt =
    tournament.status === "COMPLETED"
      ? tournament.matches.reduce<Date | null>(
          (latest, m) =>
            m.resultRecordedAt && (!latest || m.resultRecordedAt > latest)
              ? m.resultRecordedAt
              : latest,
          null,
        )
      : null;

  const minimumEnrollmentCount =
    tournament.structure === "GROUP_KNOCKOUT" && tournament.knockoutCutoff
      ? Math.max(
          4,
          getRequiredMembersForCutoff(
            tournament.knockoutCutoff,
            tournament.format,
            tournament.teamSize,
          ),
        )
      : 4;

  /**
   * What a folded round says about itself. In "My matches" a round is your one
   * match, so it names the opponent and when you play (an agenda you can scan);
   * otherwise it is how many matches have been played.
   */
  const roundMeta = (ms: PageMatch[]) => {
    const [only] = ms;
    if (mode === "mine" && ms.length === 1 && only.entrantBId !== null && !only.winnerId) {
      const opponentId = userSideOf(only) === "A" ? only.entrantBId : only.entrantAId;
      const slot = plannedByMatchId[only.id];
      return [
        `vs ${sideName(only, opponentId)}`,
        slot && planTimeZone ? formatPlannedTime(slot.startMs, planTimeZone, planNowMs) : null,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    return playedMeta(ms);
  };
  const singleEliminationOpen = openRoundsFor(rounds);
  const groupOpen = openRoundsFor(groupRounds, "GROUP");
  const knockoutOpen = openRoundsFor(knockoutRounds, "KNOCKOUT");

  /** Broadcast-style match card: rows with big score numerals on the right. */
  const renderScoreRow = (
    name: string,
    score: number | null,
    isWinner: boolean,
    muted: boolean,
    badge?: { color: string; colorName: string; number: number },
  ) => (
    <div
      className={cn(
        "flex items-center justify-between gap-3 py-1",
        muted ? "text-foreground/55" : "text-foreground",
      )}
    >
      <span className="flex min-w-0 items-center gap-2 text-sm">
        {badge && <EntrantBadge badge={badge} />}
        <span
          className={cn("min-w-0 truncate", isWinner && "font-semibold")}
          title={name}
          style={
            isWinner && badge
              ? { color: entrantTextColor(badge.color) }
              : isWinner
                ? { color: "var(--primary)" }
                : undefined
          }
        >
          {name}
        </span>
      </span>
      <span
        className={cn(
          "font-heading text-xl font-bold tabular-nums tracking-tight",
          isWinner ? "" : muted ? "text-muted-foreground" : "text-foreground",
        )}
        style={isWinner && badge ? { color: entrantTextColor(badge.color) } : undefined}
      >
        {score ?? "–"}
      </span>
    </div>
  );

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <Link
          href={`/clubs/${clubId}`}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          ← Back to club
        </Link>

        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="eyebrow text-primary">
                  {tournament.format}
                  {tournament.teamSize ? ` · TEAMS OF ${tournament.teamSize}` : ""}
                </span>
                <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight">
                  {tournament.title}
                </h1>
                {isAdmin && (
                  <TournamentTitleEditor
                    tournamentId={tournament.id}
                    title={tournament.title}
                  />
                )}
              </div>
              <StatusBadge status={tournament.status} />
            </div>
            <p className="pt-1 text-sm text-muted-foreground">
              {tournament.structure === "SINGLE_ELIMINATION"
                ? "Single elimination — winners advance; an unmatched entrant receives a knockout bye. Each match is one game to 21."
                : `Group + knockout — every entrant pair plays once; an odd group has a rest round, then the top ${tournament.knockoutCutoff} advance. Group matches are ${tournament.bestOf3 ? "best of 3 games — first to win 2 games takes the match" : "a single game to 21"}; knockout matches, final included, are ${isBestOf3Match(tournament, "KNOCKOUT") ? "best of 3 games" : "a single game to 21"}.`}
            </p>
            {isAdmin &&
              tournament.structure === "GROUP_KNOCKOUT" &&
              (tournament.status === "ENROLLING" ||
                tournament.status === "ACTIVE" ||
                tournament.status === "PAUSED") &&
              !tournament.matches.some(
                (m) => m.stage === "KNOCKOUT" && m.games.length > 0,
              ) && (
                <KnockoutFormatEditor
                  tournamentId={tournament.id}
                  bestOf3={isBestOf3Match(tournament, "KNOCKOUT")}
                />
              )}
          </CardHeader>
          {((tournament.status === "COMPLETED" && finalMatch?.winnerId) ||
            tournament.startsAt ||
            completedAt) && (
          <CardContent className="flex flex-col gap-4 pt-6">
            {tournament.status === "COMPLETED" && finalMatch?.winnerId && (
              <p className="flex items-center gap-2 rounded-lg border border-gold/40 bg-gold/10 px-4 py-2.5 text-sm text-gold">
                <TrophyIcon className="size-4" />
                <span className="eyebrow text-gold">CHAMPION</span>
                <strong className="font-heading text-base font-bold">
                  {entrantName(finalMatch.winnerId)}
                </strong>
              </p>
            )}

            {(tournament.startsAt || completedAt) && (
              <div className="flex flex-wrap gap-2">
                {tournament.startsAt && (
                  <p className="flex w-fit items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm text-primary">
                    <span className="eyebrow">
                      {completedAt ? "STARTED" : "STARTS"}
                    </span>
                    <strong className="font-heading text-sm font-semibold">
                      {formatTournamentStartDate(tournament.startsAt)}
                    </strong>
                  </p>
                )}
                {completedAt && (
                  <p className="flex w-fit items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-1.5 text-sm text-primary">
                    <span className="eyebrow">COMPLETED</span>
                    <strong className="font-heading text-sm font-semibold">
                      {formatTournamentCompletedDate(
                        completedAt,
                        tournament.timeZone,
                      )}
                    </strong>
                  </p>
                )}
              </div>
            )}
          </CardContent>
          )}
        </Card>
      </div>

      {/* One table for the whole tournament: group results, then how far each
          entrant got in the knockout. It leads the page because it answers
          "how is everyone doing" before any match detail. */}
      {tournament.structure === "GROUP_KNOCKOUT" && tournament.status !== "ENROLLING" && (
        <Card>
          <CardHeader>
            <span className="eyebrow">STANDINGS</span>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <StandingsTable
              rows={standings}
              entrantName={entrantName}
              badgeByEntrant={(entrantId) => badgesByEntrant.get(entrantId)}
              advanceCount={tournament.knockoutCutoff}
            />
            {tournament.knockoutCutoff != null && (
              <p className="text-xs text-muted-foreground">
                Top {tournament.knockoutCutoff} go through to the knockout. W, L and Pts
                include knockout matches.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {canManage && (
        <CollapsibleCard
          id="manage"
          title="MANAGE TOURNAMENT"
          meta={
            tournament.sessions.length > 0
              ? `${tournament.sessions.length} session${tournament.sessions.length === 1 ? "" : "s"} · ${tournament.matchMinutes} min per match`
              : "Court hours not set"
          }
        >
          <div className="flex flex-col gap-5">
            <TournamentStartDateForm
              tournamentId={tournament.id}
              currentStartsAt={
                tournament.startsAt
                  ? tournament.startsAt.toISOString().slice(0, 10)
                  : null
              }
            />
            <ScheduleConfigForm
              tournamentId={tournament.id}
              initial={{
                matchMinutes: tournament.matchMinutes,
                timeZone: tournament.timeZone,
                repeatWeekdays: parseWeekdays(tournament.repeatWeekdays),
                sessions: tournament.sessions.map((s) => ({
                  date: s.date,
                  startTime: s.startTime,
                  endTime: s.endTime,
                })),
              }}
              defaultDate={
                (tournament.startsAt ?? new Date()).toISOString().slice(0, 10)
              }
            />
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              {tournament.status === "ENROLLING" && (
                <Link
                  href={`/clubs/${clubId}/tournaments/${tournament.id}/edit`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Edit settings
                </Link>
              )}
              {tournament.status !== "PAUSED" && (
                <PauseTournamentButton tournamentId={tournament.id} />
              )}
              <CancelTournamentButton
                tournamentId={tournament.id}
                label="Archive tournament"
              />
            </div>
          </div>
        </CollapsibleCard>
      )}

      {tournament.status !== "ENROLLING" && (
        <CollapsibleCard
          title={`ENTRANTS (${tournament.entrants.length})`}
          meta={
            userEntrant &&
            !userEntrant.name &&
            (tournament.status === "ACTIVE" || tournament.status === "PAUSED")
              ? "Name your team"
              : undefined
          }
        >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {tournament.entrants.map((e) => {
                const badge = badgesByEntrant.get(e.id);
                return (
                  <div
                    key={e.id}
                    className="rounded-lg border border-border bg-elevated px-3.5 py-3"
                    style={
                      badge
                        ? { borderLeft: `3px solid ${badge.color}` }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      {badge && <EntrantBadge badge={badge} showColorName />}
                      <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                        avg {e.avgSkill.toFixed(1)}
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-medium">
                      <span
                        className="break-words"
                        title={formatEntrantLabel(e.members, e.name)}
                      >
                        {e.name ? (
                          <>
                            <span className="block font-heading text-base font-bold tracking-tight">
                              {e.name}
                            </span>
                            <span className="block text-muted-foreground">
                              {formatEntrantLabel(e.members)}
                            </span>
                          </>
                        ) : (
                          formatEntrantLabel(e.members)
                        )}
                      </span>
                    </div>
                    {(tournament.status === "ACTIVE" ||
                      tournament.status === "PAUSED") &&
                      (isAdmin ||
                        e.members.some((member) => member.userId === user.id)) && (
                        <EntrantNameEditor entrantId={e.id} name={e.name} />
                      )}
                  </div>
                );
              })}
            </div>
        </CollapsibleCard>
      )}

      {tournament.status === "ENROLLING" && (
        <>
          {draftDraw && tournament.draftDrawPublishedAt && (
            <DraftDrawCard
              groups={draftDraw.groups.map((group) =>
                group.map((id) => ({
                  membershipId: id,
                  name: clubMemberById.get(id)?.name ?? "Unknown",
                })),
              )}
              reserveName={
                draftDraw.reserveMembershipId
                  ? (clubMemberById.get(draftDraw.reserveMembershipId)?.name ??
                    "Unknown")
                  : null
              }
              publishedAt={tournament.draftDrawPublishedAt}
              currentMembershipId={currentMembershipId}
              isTrio={draftDraw.oddPlayerStrategy === "TRIO"}
            />
          )}
          <EnrollmentPanel
            tournamentId={tournament.id}
            enrolled={enrolledMembers}
            notEnrolled={notEnrolledActiveMembers}
            isAdmin={isAdmin}
            currentMembershipId={currentMembershipId}
            minimumEnrollmentCount={minimumEnrollmentCount}
          />
          {isAdmin && (
            <FinalizePanel
              tournamentId={tournament.id}
              enrolledRosterKey={enrolledMembers
                .map((member) => member.membershipId)
                .join(",")}
              draftPublishedAt={
                draftDraw
                  ? (tournament.draftDrawPublishedAt?.toISOString() ?? null)
                  : null
              }
              // Published earlier but no longer current: the roster, settings
              // or odd-player choice changed, which withdraws it.
              draftWithdrawn={
                !draftDraw && tournament.draftDrawPublishedAt !== null
              }
            />
          )}
        </>
      )}

      {tournament.status === "ACTIVE" && (
        <>
          <AutoRefresh />
          <CourtSchedulePanel
            summary={<TournamentPlanSummary plan={timePlan} isAdmin={isAdmin} />}
            queues={courtSchedule.queues}
            warnings={courtSchedule.warnings}
            showWarnings={isAdmin}
            canReorder={isAdmin && tournament.status === "ACTIVE"}
            currentTournamentId={tournament.id}
            currentMembershipId={currentMembershipId}
            planned={plannedByMatchId}
            timeZone={planTimeZone}
            nowMs={planNowMs}
            holds={holdHintByMatchId}
          />
        </>
      )}

      {tournament.status !== "ENROLLING" && tournament.matches.length > 0 && (
      <section aria-labelledby="matches-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="matches-heading" className="eyebrow">
          MATCHES
        </h2>
        {userIsEntrant && (
          <nav
            aria-label="Which matches to show"
            className="inline-flex w-fit items-center gap-1 rounded-lg border border-foreground/5 bg-black/5 p-1 dark:bg-black/25"
          >
            <Link
              href={`/clubs/${clubId}/tournaments/${tournamentId}?view=mine`}
              aria-current={mode === "mine" ? "page" : undefined}
              className={cn(
                "rounded-md px-3.5 py-1.5 text-[0.8125rem] font-semibold text-muted-foreground transition-colors hover:text-foreground",
                mode === "mine" && "bg-elevated text-foreground",
              )}
            >
              My matches
            </Link>
            <Link
              href={`/clubs/${clubId}/tournaments/${tournamentId}?view=all`}
              aria-current={mode === "all" ? "page" : undefined}
              className={cn(
                "rounded-md px-3.5 py-1.5 text-[0.8125rem] font-semibold text-muted-foreground transition-colors hover:text-foreground",
                mode === "all" && "bg-elevated text-foreground",
              )}
            >
              All matches
            </Link>
          </nav>
        )}
      </div>

      {tournament.structure === "SINGLE_ELIMINATION" &&
        rounds.map((round) => {
        const roundMatches = tournament.matches.filter(
          (m) =>
            m.round === round &&
            (mode === "all" ||
              isParticipant(m.entrantAId) ||
              isParticipant(m.entrantBId)),
        );
        if (roundMatches.length === 0) return null;

        return (
        <CollapsibleCard
          key={round}
          title={roundLabel(
            tournament.matches.filter((m) => m.round === round).length,
          )}
          meta={roundMeta(roundMatches)}
          defaultOpen={singleEliminationOpen.has(round)}
        >
            <div className="flex flex-col gap-3">
              {roundMatches
                .map((m) => {
                  const isEligible =
                    m.entrantBId !== null &&
                    (isAdmin ||
                      isParticipant(m.entrantAId) ||
                      isParticipant(m.entrantBId));
                  const isActive = tournament.status === "ACTIVE";
                  const canRecord = isEligible && isActive && !m.winnerId;
                  const canCorrect = isEligible && isActive && !!m.winnerId;
                  const isBye = m.entrantBId === null;

                  if (isBye) {
                    return (
                      <div
                        key={m.id}
                        className="rounded-lg border border-dashed border-border bg-elevated p-3.5"
                      >
                        <div className="text-sm font-medium">
                          {sideName(m, m.entrantAId)}
                        </div>
                        <div className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                          advances via bye
                        </div>
                      </div>
                    );
                  }

                  const winnerIsA = m.winnerId === m.entrantAId;
                  const winnerIsB = m.winnerId === m.entrantBId;

                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "rounded-lg border border-border bg-elevated p-3.5",
                        canRecord && "border-primary/40 bg-primary/5",
                      )}
                    >
                      <div className="divide-y divide-border/60">
                        {renderScoreRow(
                          sideName(m, m.entrantAId),
                          m.scoreA,
                          winnerIsA,
                          m.winnerId !== null && !winnerIsA,
                          entrantBadge(m.entrantAId),
                        )}
                        {renderScoreRow(
                          sideName(m, m.entrantBId),
                          m.scoreB,
                          winnerIsB,
                          m.winnerId !== null && !winnerIsB,
                          entrantBadge(m.entrantBId),
                        )}
                      </div>
                      {m.winnerId && (
                        <div className="mt-2.5">
                          <WinnerBadge name={sideName(m, m.winnerId)} />
                        </div>
                      )}
                      {(courtBadgeText(m) || plannedBadgeText(m) || needsScore(m)) && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {courtBadgeText(m) && (
                            <Badge
                              variant="outline"
                              className="font-mono text-[0.6875rem] tracking-[0.08em]"
                            >
                              COURT: {courtBadgeText(m)}
                            </Badge>
                          )}
                          {needsScore(m) && (
                            <Badge
                              variant="outline"
                              className="border-amber-500/50 font-mono text-[0.6875rem] tracking-[0.08em] text-amber-500"
                            >
                              OVERDUE · ENTER THE SCORE
                            </Badge>
                          )}
                          {plannedBadgeText(m) && (
                            <Badge
                              variant="outline"
                              className="font-mono text-[0.6875rem] tracking-[0.08em]"
                            >
                              {plannedBadgeText(m)}
                            </Badge>
                          )}
                        </div>
                      )}
                      {isAdmin && isActive && !isBye && (
                        <div className="mt-2.5">
                          <MatchCourtSelect
                            matchId={m.id}
                            courts={courtOptions}
                            assignedCourtId={m.courtId}
                          />
                        </div>
                      )}
                      {showLineupControls(m) && (
                        <MatchLineupControls
                          matchId={m.id}
                          sides={lineupSides(m)}
                          reserve={reservePerson}
                        />
                      )}
{canRecord && (
                        <div className="mt-3 flex flex-col gap-3 border-t border-border pt-3">
                          {holdReasonByMatchId[m.id] ? (
                            <HeldScoreGate
                              reason={holdReasonByMatchId[m.id]}
                              canOverride={isAdmin}
                            >
                              <ScoreEntryForm
                                matchId={m.id}
                                entrantAName={sideName(m, m.entrantAId)}
                                entrantBName={sideName(m, m.entrantBId)}
                                userSide={userSideOf(m)}
                              />
                            </HeldScoreGate>
                          ) : (
                            <>
                              <ScoreEntryForm
                                matchId={m.id}
                                entrantAName={sideName(m, m.entrantAId)}
                                entrantBName={sideName(m, m.entrantBId)}
                                userSide={userSideOf(m)}
                              />
                              <Link
                                href={`/clubs/${clubId}/tournaments/${tournament.id}/matches/${m.id}/live`}
                                className="inline-flex w-fit items-center gap-1.5 font-mono text-xs font-semibold tracking-[0.06em] text-primary hover:underline"
                              >
                                LIVE SCORE →
                              </Link>
                            </>
                          )}
                        </div>
                      )}
                      {canCorrect && (
                        <Collapsible className="mt-3 border-t border-border pt-3">
                          <CollapsibleTrigger className="cursor-pointer font-mono text-xs text-muted-foreground hover:text-foreground">
                            EDIT RESULT
                          </CollapsibleTrigger>
                          <CollapsibleContent className="mt-2">
                            <ScoreEntryForm
                              matchId={m.id}
                              entrantAName={sideName(m, m.entrantAId)}
                              entrantBName={sideName(m, m.entrantBId)}
                              mode="correct"
                              initialScoreA={m.scoreA ?? undefined}
                              initialScoreB={m.scoreB ?? undefined}
                            />
                          </CollapsibleContent>
                        </Collapsible>
                      )}
                    </div>
                  );
                })}
            </div>
        </CollapsibleCard>
        );
      })}
      {mode === "all" &&
        pendingBracketRounds.map(({ round, matchCount }) => (
          <CollapsibleCard
            key={`pending-round-${round}`}
            title={`${roundLabel(matchCount)} · PENDING`}
            meta={`${matchCount} match${matchCount === 1 ? "" : "es"}`}
          >
              <div className="flex flex-col gap-3">
                {Array.from({ length: matchCount }, (_, matchIndex) => {
                  const firstSlot = matchIndex * 2 + 1;
                  return (
                    <div
                      key={`pending-${round}-${matchIndex}`}
                      className="rounded-lg border border-dashed border-border bg-elevated p-3.5"
                    >
                      <div className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                        Winner of Round {round - 1}, Match {firstSlot}
                      </div>
                      <div className="mt-1 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                        vs Winner of Round {round - 1}, Match {firstSlot + 1}
                      </div>
                    </div>
                  );
                })}
              </div>
          </CollapsibleCard>
        ))}

      {tournament.structure === "GROUP_KNOCKOUT" && (() => {
        const isActive = tournament.status === "ACTIVE";

        const renderMatch = (m: (typeof tournament.matches)[number]) => {
          const isEligible =
            isAdmin || isParticipant(m.entrantAId) || isParticipant(m.entrantBId);
          const canRecord = isEligible && isActive;
          const canCorrect = isEligible && isActive;
          const gamesWonA = m.games.filter((g) => g.winnerSide === "A").length;
          const gamesWonB = m.games.filter((g) => g.winnerSide === "B").length;
          // Best-of-3 shows games won; single-game shows the game score.
          const matchBestOf3 = isBestOf3Match(tournament, m.stage);
          const scoreA =
            matchBestOf3
              ? m.games.length > 0
                ? gamesWonA
                : null
              : (m.games[0]?.scoreA ?? null);
          const scoreB =
            matchBestOf3
              ? m.games.length > 0
                ? gamesWonB
                : null
              : (m.games[0]?.scoreB ?? null);

          return (
            <div
              key={m.id}
              className={cn(
                "rounded-lg border border-border bg-elevated p-3.5",
                canRecord && !m.winnerId && "border-primary/40 bg-primary/5",
              )}
            >
              <div className="divide-y divide-border/60">
                {renderScoreRow(
                  sideName(m, m.entrantAId),
                  scoreA,
                  m.winnerId === m.entrantAId,
                  m.winnerId !== null && m.winnerId !== m.entrantAId,
                  entrantBadge(m.entrantAId),
                )}
                {renderScoreRow(
                  sideName(m, m.entrantBId),
                  scoreB,
                  m.winnerId === m.entrantBId,
                  m.winnerId !== null && m.winnerId !== m.entrantBId,
                  entrantBadge(m.entrantBId),
                )}
              </div>
              {m.winnerId && (
                <div className="mt-2.5">
                  <WinnerBadge name={sideName(m, m.winnerId)} />
                </div>
              )}
              {(courtBadgeText(m) || plannedBadgeText(m) || needsScore(m)) && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {courtBadgeText(m) && (
                    <Badge
                      variant="outline"
                      className="font-mono text-[0.6875rem] tracking-[0.08em]"
                    >
                      COURT: {courtBadgeText(m)}
                    </Badge>
                  )}
                  {needsScore(m) && (
                    <Badge
                      variant="outline"
                      className="border-amber-500/50 font-mono text-[0.6875rem] tracking-[0.08em] text-amber-500"
                    >
                      OVERDUE · ENTER THE SCORE
                    </Badge>
                  )}
                  {plannedBadgeText(m) && (
                    <Badge
                      variant="outline"
                      className="font-mono text-[0.6875rem] tracking-[0.08em]"
                    >
                      {plannedBadgeText(m)}
                    </Badge>
                  )}
                </div>
              )}
              {isAdmin && isActive && !m.winnerId && m.entrantBId && (
                <div className="mt-2.5">
                  <MatchCourtSelect
                    matchId={m.id}
                    courts={courtOptions}
                    assignedCourtId={m.courtId}
                  />
                </div>
              )}
              {showLineupControls(m) && (
                <MatchLineupControls
                  matchId={m.id}
                  sides={lineupSides(m)}
                  reserve={reservePerson}
                />
              )}
{(canRecord || canCorrect) && (
                <div className="mt-3 border-t border-border pt-3">
                  {(() => {
                    const panel = (
                      <MatchGamesPanel
                        matchId={m.id}
                        entrantAName={sideName(m, m.entrantAId)}
                        entrantBName={sideName(m, m.entrantBId)}
                        games={m.games}
                        winnerId={m.winnerId}
                        canRecord={canRecord}
                        canCorrect={canCorrect}
                        bestOf3={matchBestOf3}
                        userSide={userSideOf(m)}
                      />
                    );
                    return holdReasonByMatchId[m.id] ? (
                      <HeldScoreGate
                        reason={holdReasonByMatchId[m.id]}
                        canOverride={isAdmin}
                      >
                        {panel}
                      </HeldScoreGate>
                    ) : (
                      panel
                    );
                  })()}
                </div>
              )}
              {canRecord && !m.winnerId && m.entrantBId && (
                <div className="mt-3">
                  <ForfeitButton
                    matchId={m.id}
                    entrantAId={m.entrantAId}
                    entrantAName={sideName(m, m.entrantAId)}
                    entrantBId={m.entrantBId}
                    entrantBName={sideName(m, m.entrantBId)}
                    entrantABadge={entrantBadge(m.entrantAId)}
                    entrantBBadge={entrantBadge(m.entrantBId)}
                  />
                </div>
              )}
            </div>
          );
        };

        return (
          <>
            {groupRounds.map((round) => {
              const roundMatches = tournament.matches.filter(
                (m) =>
                  m.stage === "GROUP" &&
                  m.round === round &&
                  (mode === "all" ||
                    isParticipant(m.entrantAId) ||
                    isParticipant(m.entrantBId)),
              );
              const scheduledEntrantIds = new Set(
                tournament.matches
                  .filter((m) => m.stage === "GROUP" && m.round === round)
                  .flatMap((m) => [m.entrantAId, m.entrantBId].filter(Boolean)),
              );
              const restingEntrants = tournament.entrants.filter(
                (entrant) => !scheduledEntrantIds.has(entrant.id),
              );
              if (roundMatches.length === 0) return null;
              return (
                <CollapsibleCard
                  key={`group-${round}`}
                  title={`GROUP · ROUND ${round}`}
                  meta={roundMeta(roundMatches)}
                  defaultOpen={groupOpen.has(round)}
                >
                    <div className="flex flex-col gap-3">
                      {roundMatches.map(renderMatch)}
                      {mode === "all" && restingEntrants.length > 0 && (
                        <p className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                          REST ROUND ·{" "}
                          {restingEntrants
                            .map((entrant) => entrantName(entrant.id))
                            .join(", ")}
                        </p>
                      )}
                    </div>
                </CollapsibleCard>
              );
            })}

            {knockoutRounds.map((round) => {
              const roundMatches = tournament.matches.filter(
                (m) =>
                  m.stage === "KNOCKOUT" &&
                  m.round === round &&
                  (mode === "all" ||
                    isParticipant(m.entrantAId) ||
                    isParticipant(m.entrantBId)),
              );
              if (roundMatches.length === 0) return null;
              return (
                <CollapsibleCard
                  key={`knockout-${round}`}
                  title={`Knockout · ${roundLabel(
                    knockoutMatches.filter((m) => m.round === round).length,
                  )}`}
                  meta={roundMeta(roundMatches)}
                  defaultOpen={knockoutOpen.has(round)}
                >
                    <div className="flex flex-col gap-3">
                      {roundMatches.map(renderMatch)}
                    </div>
                </CollapsibleCard>
              );
            })}
          </>
        );
      })()}
      </section>
      )}
    </main>
  );
}
