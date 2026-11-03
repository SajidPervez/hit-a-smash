import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import {
  getEffectiveActiveClub,
  listClubsForUser,
} from "@/server/membership/membershipService";
import {
  getTournamentById,
  listTournamentsForClub,
} from "@/server/tournaments/tournamentService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import LiveBadge from "@/components/LiveBadge";
import EntrantBadge from "@/components/EntrantBadge";
import { assignEntrantBadges, formatEntrantLabel } from "@/lib/entrantColors";
import { roundLabel } from "@/lib/rounds";
import {
  getCourtSchedule,
  queuePositionLabel,
  queuePositions,
} from "@/server/clubs/courtSchedule";
import { describeHold, getMatchHolds } from "@/server/clubs/matchHolds";
import HeldScoreGate from "../clubs/[clubId]/tournaments/[tournamentId]/HeldScoreGate";
import MatchGamesPanel from "../clubs/[clubId]/tournaments/[tournamentId]/MatchGamesPanel";
import ScoreEntryForm from "../clubs/[clubId]/tournaments/[tournamentId]/ScoreEntryForm";
import { isBestOf3Match } from "@/server/tournaments/matchFormat";
import { cn } from "@/lib/utils";

function formatLabel(format: string) {
  if (format === "DOUBLES") return "Doubles";
  if (format === "TEAM") return "Teams";
  return "Singles";
}

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<{
    clubId?: string;
    tournamentId?: string;
    view?: string;
  }>;
}) {
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const clubs = await listClubsForUser(user.id);
  const { clubId, tournamentId, view } = await searchParams;
  const effectiveClub = await getEffectiveActiveClub(user.id, user.activeClubId);
  const club = clubs.find((candidate) => candidate.id === clubId) ?? effectiveClub;

  if (!club) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <span className="eyebrow">MATCHES</span>
            <h1 className="font-heading text-xl font-bold tracking-tight">
              No club selected
            </h1>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Join a club before opening tournament matches.
            </p>
            <Button
              nativeButton={false}
              render={<Link href="/clubs" />}
              className="self-start"
            >
              Browse clubs
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  const tournaments = await listTournamentsForClub(club.id);
  const selectedSummary = tournaments.find(
    (tournament) => tournament.id === tournamentId,
  );
  const tournament = selectedSummary
    ? await getTournamentById(selectedSummary.id)
    : null;
  const selectedView = view === "all" ? "all" : "mine";

  if (!tournament) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
              <span className="eyebrow text-primary">MATCHES · {club.name}</span>
              <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight">
                Choose a tournament
              </h1>
              <p className="text-sm text-muted-foreground">
                Open a tournament to see the current round and your matches.
              </p>
            </CardHeader>
          </Card>

          {tournaments.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-1 py-12 text-center text-sm text-muted-foreground">
                <p className="font-heading text-lg font-semibold text-foreground">
                  No tournaments yet
                </p>
                <p>
                  Your club&apos;s matches will appear after a tournament is created.
                </p>
                <Button
                  nativeButton={false}
                  render={<Link href={`/clubs/${club.id}/tournaments`} />}
                  className="mt-4"
                >
                  Open tournaments
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {tournaments.map((summary) => (
                <Link
                  key={summary.id}
                  href={`/matches?clubId=${club.id}&tournamentId=${summary.id}`}
                  className="block"
                >
                  <Card className="transition-colors hover:ring-primary/40">
                    <CardContent className="flex items-center justify-between gap-2">
                      <span className="font-heading font-bold tracking-tight">
                        {formatLabel(summary.format)}
                        {summary.teamSize ? ` · teams of ${summary.teamSize}` : ""}
                      </span>
                      {summary.status === "ACTIVE" ? (
                        <LiveBadge />
                      ) : (
                        <Badge variant="secondary">{summary.status}</Badge>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  const entrantName = (entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const entrant = tournament.entrants.find((candidate) => candidate.id === entrantId);
    return entrant ? formatEntrantLabel(entrant.members, entrant.name) : "Unknown";
  };
  const badgesByEntrant = assignEntrantBadges(tournament.entrants);
  const entrantBadge = (entrantId: string | null) =>
    entrantId ? badgesByEntrant.get(entrantId) : undefined;
  // Group/knockout matches store their result as Games: best-of-3 shows
  // games won, single-game shows the game score; single-elimination stores
  // the score directly on the match.
  const displayScores = (match: (typeof tournament.matches)[number]) => {
    if (match.stage === "GROUP" || match.stage === "KNOCKOUT") {
      if (isBestOf3Match(tournament, match.stage)) {
        if (match.games.length === 0) return [null, null] as const;
        return [
          match.games.filter((g) => g.winnerSide === "A").length,
          match.games.filter((g) => g.winnerSide === "B").length,
        ] as const;
      }
      const firstGame = match.games[0];
      return [firstGame?.scoreA ?? null, firstGame?.scoreB ?? null] as const;
    }
    return [match.scoreA, match.scoreB] as const;
  };
  const isParticipant = (entrantId: string | null) => {
    if (!entrantId) return false;
    return (
      tournament.entrants
        .find((entrant) => entrant.id === entrantId)
        ?.members.some((member) => member.userId === user.id) ?? false
    );
  };
  const matchHasUser = (match: (typeof tournament.matches)[number]) =>
    isParticipant(match.entrantAId) || isParticipant(match.entrantBId);
  const userSideOf = (match: (typeof tournament.matches)[number]) =>
    isParticipant(match.entrantAId)
      ? "A"
      : isParticipant(match.entrantBId)
        ? "B"
        : null;
  // Club admins can record or correct any match (same rule as the
  // tournament page); otherwise only the match's own players can.
  const userIsAdmin = club.role === "ADMIN";
  const canUseMatch = (match: (typeof tournament.matches)[number]) =>
    tournament.status === "ACTIVE" && (userIsAdmin || matchHasUser(match));
  const playableMatches = tournament.matches.filter(
    (match) => match.entrantBId !== null,
  );
  const currentMatch =
    playableMatches.find((match) => !match.winnerId) ??
    playableMatches[playableMatches.length - 1] ??
    tournament.matches[tournament.matches.length - 1];
  const currentRound = currentMatch?.round ?? null;
  const currentStage = currentMatch?.stage ?? null;
  // A reserve substituted into a team isn't one of its entrant members, but the
  // match is still theirs to play, so My Matches lists it. (Recording results
  // stays with the entrant's own members and admins: see canUseMatch.)
  const isMyMatch = (match: (typeof tournament.matches)[number]) =>
    matchHasUser(match) ||
    match.lineups.some((lineup) => lineup.membershipId === club.membershipId);
  const currentRoundMatches = tournament.matches.filter(
    (match) =>
      match.round === currentRound &&
      match.stage === currentStage &&
      (selectedView === "all" || isMyMatch(match)),
  );
  // In My Matches, a player whose team has no match this round (a rest slot,
  // which a rotating trio or any odd number of teams gets) would otherwise see
  // an empty page. Show their next match instead, with a note saying why.
  const myNextMatch =
    selectedView === "mine" && currentRoundMatches.length === 0
      ? playableMatches.find((match) => !match.winnerId && isMyMatch(match))
      : undefined;
  const visibleMatches = myNextMatch ? [myNextMatch] : currentRoundMatches;
  const headingRound = myNextMatch?.round ?? currentRound;
  const headingStage = myNextMatch?.stage ?? currentStage;
  const viewerIsOnATeam = tournament.entrants.some((entrant) =>
    entrant.members.some((member) => member.userId === user.id),
  );
  const viewerIsReserve =
    !!club.membershipId && tournament.reserveMembershipId === club.membershipId;
  const noMatchReason = viewerIsReserve
    ? "You're the reserve, so you're not on a team. An admin can bring you in for a match."
    : !viewerIsOnATeam
      ? "You're not on a team in this tournament."
      : "You have no more matches to play right now.";
  const queryBase = `clubId=${club.id}&tournamentId=${tournament.id}`;
  // Where each unfinished match is scheduled: its court and place in that
  // court's queue ("now", "next", "#3 in line").
  const courtSchedule = await getCourtSchedule(club.id);
  // A match can't be scored while one of its players is still in another one.
  const holds =
    tournament.status === "ACTIVE" ? await getMatchHolds(club.id) : new Map();
  const holdReason = (matchId: string) => {
    const hold = holds.get(matchId);
    return hold ? describeHold(hold) : null;
  };
  const courtPositions = queuePositions(courtSchedule.queues);
  const courtLabels = new Map(
    courtSchedule.queues.map((queue) => [queue.courtId, queue.label]),
  );
  const courtBadgeText = (match: { id: string; courtId: string | null }) => {
    if (!match.courtId) return null;
    const label = courtLabels.get(match.courtId);
    if (!label) return null;
    const position = courtPositions.get(match.id);
    return position === undefined
      ? label
      : `${label} · ${queuePositionLabel(position)}`;
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <div className="flex flex-col gap-3">
              <Link
                href={`/clubs/${club.id}/tournaments`}
                className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeftIcon className="size-4" />
                Tournaments
              </Link>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="eyebrow text-primary">MATCHES · {club.name}</span>
                  <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight">
                    {formatLabel(tournament.format)}
                  </h1>
                </div>
                <div className="flex items-center gap-3">
                  {tournament.status === "ACTIVE" ? (
                    <LiveBadge />
                  ) : (
                    <Badge variant="secondary">{tournament.status}</Badge>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    nativeButton={false}
                    render={
                      <Link href={`/clubs/${club.id}/tournaments/${tournament.id}/bracket`} />
                    }
                  >
                    View bracket
                  </Button>
                </div>
              </div>
              <Tabs value={selectedView}>
                <TabsList aria-label="Match views">
                  <TabsTrigger
                    value="mine"
                    nativeButton={false}
                    render={<Link href={`/matches?${queryBase}&view=mine`} />}
                  >
                    My Matches
                  </TabsTrigger>
                  <TabsTrigger
                    value="all"
                    nativeButton={false}
                    render={<Link href={`/matches?${queryBase}&view=all`} />}
                  >
                    All Matches
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <span className="eyebrow">
              {headingStage === "GROUP"
                ? `Group · Round ${headingRound ?? "—"}`
                : `Knockout · ${roundLabel(
                    tournament.matches.filter(
                      (m) =>
                        m.round === headingRound && m.stage === headingStage,
                    ).length,
                  )}`}
              {myNextMatch ? " · your next match" : ""}
            </span>
          </CardHeader>
          <CardContent>
            {myNextMatch && (
              <p
                role="status"
                className="mb-3 rounded-lg border border-border bg-elevated p-3 text-sm"
              >
                <span className="font-medium">
                  Your team doesn&apos;t play in{" "}
                  {currentStage === "GROUP"
                    ? `Group Round ${currentRound ?? "—"}`
                    : "this round"}
                  .
                </span>{" "}
                {viewerIsOnATeam
                  ? "It rests this round, which happens when there is an odd number of teams. Your next match is below."
                  : "Your next match is below."}
              </p>
            )}
            {visibleMatches.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                <p className="font-heading text-lg font-semibold text-foreground">
                  {selectedView === "mine"
                    ? "No matches for you this round"
                    : "No matches this round"}
                </p>
                <p className="mt-1">
                  {tournament.status === "ENROLLING"
                    ? "Matches appear after the tournament is finalized"
                    : selectedView === "mine"
                      ? noMatchReason
                      : "The next round will appear when this one is complete"}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleMatches.map((match) => {
                  const canRecord = canUseMatch(match) && !match.winnerId;
                  const canCorrect = canUseMatch(match) && !!match.winnerId;
                  const isWaiting =
                    !canRecord && !canCorrect && !match.winnerId && match.entrantBId !== null;
                  const winnerIsA = match.winnerId === match.entrantAId;
                  const winnerIsB = match.winnerId === match.entrantBId;
                  const [displayScoreA, displayScoreB] = displayScores(match);
                  return (
                    <article
                      key={match.id}
                      className={cn(
                        "rounded-lg border border-border bg-elevated p-3.5",
                        canRecord && !match.winnerId && "border-primary/40 bg-primary/5",
                      )}
                    >
                      <div className="divide-y divide-border/60">
                        <div
                          className={cn(
                            "flex items-center justify-between gap-3 py-1",
                            match.winnerId && !winnerIsA
                              ? "text-muted-foreground"
                              : "text-foreground",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2 text-sm">
                            {entrantBadge(match.entrantAId) && (
                              <EntrantBadge badge={entrantBadge(match.entrantAId)!} />
                            )}
                            <span
                              className={cn("truncate", winnerIsA && "font-semibold")}
                              title={entrantName(match.entrantAId)}
                              style={
                                winnerIsA && entrantBadge(match.entrantAId)
                                  ? { color: entrantBadge(match.entrantAId)!.color }
                                  : undefined
                              }
                            >
                              {entrantName(match.entrantAId)}
                            </span>
                          </span>
                          {displayScoreA !== null && (
                            <span
                              className={cn(
                                "font-heading text-xl font-bold tabular-nums tracking-tight",
                                winnerIsA ? "" : "text-muted-foreground",
                              )}
                              style={
                                winnerIsA && entrantBadge(match.entrantAId)
                                  ? { color: entrantBadge(match.entrantAId)!.color }
                                  : undefined
                              }
                            >
                              {displayScoreA}
                            </span>
                          )}
                        </div>
                        <div
                          className={cn(
                            "flex items-center justify-between gap-3 py-1",
                            match.winnerId && !winnerIsB
                              ? "text-muted-foreground"
                              : "text-foreground",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2 text-sm">
                            {entrantBadge(match.entrantBId) && (
                              <EntrantBadge badge={entrantBadge(match.entrantBId)!} />
                            )}
                            <span
                              className={cn("truncate", winnerIsB && "font-semibold")}
                              title={entrantName(match.entrantBId)}
                              style={
                                winnerIsB && entrantBadge(match.entrantBId)
                                  ? { color: entrantBadge(match.entrantBId)!.color }
                                  : undefined
                              }
                            >
                              vs {entrantName(match.entrantBId)}
                            </span>
                          </span>
                          {displayScoreB !== null && (
                            <span
                              className={cn(
                                "font-heading text-xl font-bold tabular-nums tracking-tight",
                                winnerIsB ? "" : "text-muted-foreground",
                              )}
                              style={
                                winnerIsB && entrantBadge(match.entrantBId)
                                  ? { color: entrantBadge(match.entrantBId)!.color }
                                  : undefined
                              }
                            >
                              {displayScoreB}
                            </span>
                          )}
                        </div>
                      </div>
                      {match.winnerId && (
                        <div className="mt-2.5">
                          <Badge>
                            WINNER: {entrantName(match.winnerId).toUpperCase()}
                          </Badge>
                        </div>
                      )}
                      <div className={cn(match.winnerId || canRecord ? "mt-3" : "mt-3")}>
                        {match.stage === "GROUP" || match.stage === "KNOCKOUT" ? (
                          (() => {
                            const panel = (
                              <MatchGamesPanel
                                matchId={match.id}
                                entrantAName={entrantName(match.entrantAId)}
                                entrantBName={entrantName(match.entrantBId)}
                                games={match.games}
                                winnerId={match.winnerId}
                                canRecord={canRecord}
                                canCorrect={canCorrect}
                                bestOf3={isBestOf3Match(tournament, match.stage)}
                                userSide={userSideOf(match)}
                              />
                            );
                            const reason = canRecord ? holdReason(match.id) : null;
                            return reason ? (
                              <HeldScoreGate reason={reason} canOverride={userIsAdmin}>
                                {panel}
                              </HeldScoreGate>
                            ) : (
                              panel
                            );
                          })()
                        ) : (
                          canRecord &&
                          match.entrantBId &&
                          (match.winnerId ? (
                            <ScoreEntryForm
                              matchId={match.id}
                              entrantAName={entrantName(match.entrantAId)}
                              entrantBName={entrantName(match.entrantBId)}
                              mode="correct"
                              initialScoreA={match.scoreA ?? undefined}
                              initialScoreB={match.scoreB ?? undefined}
                            />
                          ) : holdReason(match.id) ? (
                            <HeldScoreGate
                              reason={holdReason(match.id)!}
                              canOverride={userIsAdmin}
                            >
                              <ScoreEntryForm
                                matchId={match.id}
                                entrantAName={entrantName(match.entrantAId)}
                                entrantBName={entrantName(match.entrantBId)}
                                userSide={userSideOf(match)}
                              />
                            </HeldScoreGate>
                          ) : (
                            <ScoreEntryForm
                              matchId={match.id}
                              entrantAName={entrantName(match.entrantAId)}
                              entrantBName={entrantName(match.entrantBId)}
                              userSide={userSideOf(match)}
                            />
                          ))
                        )}
                      </div>
                      {!match.winnerId && courtBadgeText(match) && (
                        <div className="mt-3">
                          <Badge
                            variant={courtPositions.get(match.id) === 0 ? "default" : "outline"}
                            className="font-mono text-[0.6875rem] uppercase tracking-[0.08em]"
                          >
                            Court: {courtBadgeText(match)}
                          </Badge>
                          {canRecord && courtPositions.get(match.id) === -1 && (
                            <Badge
                              variant="outline"
                              className="ml-1.5 border-amber-500/50 font-mono text-[0.6875rem] tracking-[0.08em] text-amber-500"
                            >
                              OVERDUE · ENTER THE SCORE
                            </Badge>
                          )}
                        </div>
                      )}
                      {isWaiting && (
                        <p className="mt-3 border-t border-border pt-3 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                          Waiting for result — a player in this match or a club admin records it
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
