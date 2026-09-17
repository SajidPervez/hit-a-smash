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
import MatchGamesPanel from "../clubs/[clubId]/tournaments/[tournamentId]/MatchGamesPanel";
import ScoreEntryForm from "../clubs/[clubId]/tournaments/[tournamentId]/ScoreEntryForm";

function formatLabel(format: string) {
  if (format === "DOUBLES") return "Doubles";
  if (format === "TEAM") return "Teams";
  return "Singles";
}

function statusBadgeClass(status: string) {
  return status === "ACTIVE"
    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
    : "";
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
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Matches
            </span>
            <h1 className="font-heading text-xl font-semibold">No club selected</h1>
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
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Matches · {club.name}
              </span>
              <h1 className="font-heading text-xl font-semibold">Choose a tournament</h1>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Open a tournament to see the current round and your matches.
              </p>
            </CardContent>
          </Card>

          {tournaments.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">No tournaments yet</p>
                <p className="mt-1">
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
                  <Card className="transition-colors hover:bg-muted/40">
                    <CardContent className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {formatLabel(summary.format)}
                        {summary.teamSize ? ` · teams of ${summary.teamSize}` : ""}
                      </span>
                      <Badge
                        variant="outline"
                        className={statusBadgeClass(summary.status)}
                      >
                        {summary.status}
                      </Badge>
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
    return entrant?.members.map((member) => member.name).join(" & ") ?? "Unknown";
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
  const playableMatches = tournament.matches.filter(
    (match) => match.entrantBId !== null,
  );
  const currentMatch =
    playableMatches.find((match) => !match.winnerId) ??
    playableMatches[playableMatches.length - 1] ??
    tournament.matches[tournament.matches.length - 1];
  const currentRound = currentMatch?.round ?? null;
  const currentStage = currentMatch?.stage ?? null;
  const currentRoundMatches = tournament.matches.filter(
    (match) =>
      match.round === currentRound &&
      match.stage === currentStage &&
      (selectedView === "all" || matchHasUser(match)),
  );
  const queryBase = `clubId=${club.id}&tournamentId=${tournament.id}`;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardContent className="flex flex-col gap-4">
            <Link
              href={`/clubs/${club.id}/tournaments`}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeftIcon className="size-4" />
              Tournaments
            </Link>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Matches · {club.name}
                </span>
                <h1 className="font-heading text-xl font-semibold">
                  {formatLabel(tournament.format)}
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline" className={statusBadgeClass(tournament.status)}>
                  {tournament.status}
                </Badge>
                <Button
                  variant="secondary"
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
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {currentStage === "GROUP" ? "Group" : "Round"} {currentRound ?? "—"}
            </span>
          </CardHeader>
          <CardContent>
            {currentRoundMatches.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">
                  {selectedView === "mine"
                    ? "No matches for you this round"
                    : "No matches this round"}
                </p>
                <p className="mt-1">
                  {tournament.status === "ENROLLING"
                    ? "Matches appear after the tournament is finalized"
                    : "The next round will appear when this one is complete"}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {currentRoundMatches.map((match) => {
                  const participant = matchHasUser(match);
                  const canRecord = participant && tournament.status === "ACTIVE";
                  const canCorrect = participant && tournament.status === "ACTIVE";
                  return (
                    <article
                      key={match.id}
                      className="rounded-lg border border-border bg-card p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium">{entrantName(match.entrantAId)}</span>
                        {match.scoreA !== null && (
                          <span className="font-mono tabular-nums">({match.scoreA})</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                        <span>
                          vs {entrantName(match.entrantBId)}
                          {match.scoreB !== null && ` (${match.scoreB})`}
                        </span>
                        {match.winnerId && (
                          <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                          >
                            Winner: {entrantName(match.winnerId)}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-2">
                        {match.stage === "GROUP" || match.stage === "KNOCKOUT" ? (
                          <MatchGamesPanel
                            matchId={match.id}
                            entrantAName={entrantName(match.entrantAId)}
                            entrantBName={entrantName(match.entrantBId)}
                            games={match.games}
                            winnerId={match.winnerId}
                            canRecord={canRecord}
                            canCorrect={canCorrect}
                          />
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
                          ) : (
                            <ScoreEntryForm
                              matchId={match.id}
                              entrantAName={entrantName(match.entrantAId)}
                              entrantBName={entrantName(match.entrantBId)}
                            />
                          ))
                        )}
                      </div>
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
