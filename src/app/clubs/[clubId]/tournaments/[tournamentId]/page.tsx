import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon, TrophyIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { listEnrollments } from "@/server/tournaments/enrollmentService";
import { getGroupStandings } from "@/server/tournaments/groupMatchService";
import ScoreEntryForm from "./ScoreEntryForm";
import CancelTournamentButton from "./CancelTournamentButton";
import PauseTournamentButton from "./PauseTournamentButton";
import EnrollmentPanel from "./EnrollmentPanel";
import FinalizePanel from "./FinalizePanel";
import StandingsTable from "./StandingsTable";
import MatchGamesPanel from "./MatchGamesPanel";
import ForfeitButton from "./ForfeitButton";
import { getPendingBracketRounds } from "./pendingBracketRounds";
import { getRequiredMembersForCutoff } from "@/lib/tournamentCapacity";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

function StatusBadge({ status }: { status: string }) {
  if (status === "ACTIVE") {
    return (
      <Badge
        variant="outline"
        className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
      >
        {status}
      </Badge>
    );
  }
  if (status === "PAUSED") {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/30 bg-amber-500/10 text-amber-500"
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
      ? (await getGroupStandings(tournamentId)).standings
      : [];
  const enrolledIds = new Set(enrolledMembers.map((e) => e.membershipId));
  const notEnrolledActiveMembers = club.memberships
    .filter((m) => m.status === "ACTIVE" && !enrolledIds.has(m.id))
    .map((m) => ({ membershipId: m.id, name: m.name }));

  const entrantName = (entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.map((m) => m.name).join(" & ") ?? "Unknown";
  };

  const isParticipant = (entrantId: string | null) => {
    if (!entrantId) return false;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.some((m) => m.userId === user.id) ?? false;
  };

  const userIsEntrant = tournament.entrants.some((e) =>
    e.members.some((m) => m.userId === user.id),
  );
  const mode = userIsEntrant && view !== "all" ? "mine" : "all";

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

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div>
        <Link
          href={`/clubs/${clubId}`}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Back to club
        </Link>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h1 className="text-xl font-semibold">{tournament.title}</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  {tournament.format}
                  {tournament.teamSize ? ` · teams of ${tournament.teamSize}` : ""}
                </p>
              </div>
              <StatusBadge status={tournament.status} />
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              {tournament.structure === "SINGLE_ELIMINATION"
                ? "Single elimination — winners advance; an unmatched entrant receives a knockout bye."
                : `Group + knockout — every entrant pair plays once; an odd group has a rest round, then the top ${tournament.knockoutCutoff} advance.`}
            </p>

            {tournament.status === "COMPLETED" && finalMatch?.winnerId && (
              <p className="flex items-center gap-2 text-sm">
                <TrophyIcon className="size-4 text-amber-500" />
                Champion: <strong>{entrantName(finalMatch.winnerId)}</strong>
              </p>
            )}

            {isAdmin &&
              (tournament.status === "ACTIVE" || tournament.status === "ENROLLING") && (
                <div className="flex flex-wrap items-center gap-2">
                  <PauseTournamentButton tournamentId={tournament.id} />
                  <CancelTournamentButton
                    tournamentId={tournament.id}
                    label="Archive tournament"
                  />
                </div>
              )}
            {isAdmin && tournament.status === "PAUSED" && (
              <div className="flex flex-wrap items-center gap-2">
                <CancelTournamentButton
                  tournamentId={tournament.id}
                  label="Archive tournament"
                />
              </div>
            )}

            {userIsEntrant && (
              <div className="inline-flex w-fit items-center gap-1 rounded-lg bg-muted p-[3px]">
                <Link
                  href={`/clubs/${clubId}/tournaments/${tournamentId}?view=mine`}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition-colors",
                    mode === "mine" && "bg-background text-foreground shadow-sm",
                  )}
                >
                  My matches
                </Link>
                <Link
                  href={`/clubs/${clubId}/tournaments/${tournamentId}?view=all`}
                  className={cn(
                    "rounded-md px-3 py-1 text-sm font-medium text-muted-foreground transition-colors",
                    mode === "all" && "bg-background text-foreground shadow-sm",
                  )}
                >
                  All matches
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {tournament.status === "ENROLLING" ? (
        <>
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
            />
          )}
        </>
      ) : (
        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Entrants
            </span>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {tournament.entrants.map((e) => (
                <div
                  key={e.id}
                  className="rounded-lg border border-border bg-card p-3"
                >
                  <div className="text-sm font-medium">
                    {e.members.map((m) => m.name).join(" & ")}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    avg skill {e.avgSkill.toFixed(1)}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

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
        <Card key={round}>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Round {round}
            </span>
          </CardHeader>
          <CardContent>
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
                        className="rounded-lg border border-dashed border-border bg-card p-3"
                      >
                        <div className="text-sm font-medium">
                          {entrantName(m.entrantAId)}
                        </div>
                        <div className="text-sm text-muted-foreground">vs Bye</div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "rounded-lg border border-border bg-card p-3",
                        canRecord && "border-primary/40",
                      )}
                    >
                      <div className="text-sm font-medium">
                        {entrantName(m.entrantAId)}
                        {m.scoreA !== null ? ` (${m.scoreA})` : ""}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                        <span>
                          vs {entrantName(m.entrantBId)}
                          {m.scoreB !== null ? ` (${m.scoreB})` : ""}
                        </span>
                        {m.winnerId && (
                          <Badge>
                            WINNER: {entrantName(m.winnerId).toUpperCase()}
                          </Badge>
                        )}
                      </div>
                      {canRecord && (
                        <div className="mt-3 flex flex-col gap-2">
                          <ScoreEntryForm
                            matchId={m.id}
                            entrantAName={entrantName(m.entrantAId)}
                            entrantBName={entrantName(m.entrantBId)}
                          />
                          <Link
                            href={`/clubs/${clubId}/tournaments/${tournament.id}/matches/${m.id}/live`}
                            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                          >
                            Live score →
                          </Link>
                        </div>
                      )}
                      {canCorrect && (
                        <Collapsible className="mt-3">
                          <CollapsibleTrigger className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
                            Edit result
                          </CollapsibleTrigger>
                          <CollapsibleContent className="mt-2">
                            <ScoreEntryForm
                              matchId={m.id}
                              entrantAName={entrantName(m.entrantAId)}
                              entrantBName={entrantName(m.entrantBId)}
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
          </CardContent>
        </Card>
        );
      })}
      {mode === "all" &&
        pendingBracketRounds.map(({ round, matchCount }) => (
          <Card key={`pending-round-${round}`}>
            <CardHeader>
              <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Round {round} · Pending
              </span>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-3">
                {Array.from({ length: matchCount }, (_, matchIndex) => {
                  const firstSlot = matchIndex * 2 + 1;
                  return (
                    <div
                      key={`pending-${round}-${matchIndex}`}
                      className="rounded-lg border border-dashed border-border bg-card p-3"
                    >
                      <div className="text-sm text-muted-foreground">
                        Winner of Round {round - 1}, Match {firstSlot}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        vs Winner of Round {round - 1}, Match {firstSlot + 1}
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        ))}

      {tournament.structure === "GROUP_KNOCKOUT" && tournament.status !== "ENROLLING" && (() => {
        const isActive = tournament.status === "ACTIVE";

        const renderMatch = (m: (typeof tournament.matches)[number]) => {
          const isEligible =
            isAdmin || isParticipant(m.entrantAId) || isParticipant(m.entrantBId);
          const canRecord = isEligible && isActive;
          const canCorrect = isEligible && isActive;

          return (
            <div
              key={m.id}
              className={cn(
                "rounded-lg border border-border bg-card p-3",
                canRecord && !m.winnerId && "border-primary/40",
              )}
            >
              <div className="text-sm font-medium">{entrantName(m.entrantAId)}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                <span>vs {entrantName(m.entrantBId)}</span>
                {m.winnerId && (
                  <Badge>WINNER: {entrantName(m.winnerId).toUpperCase()}</Badge>
                )}
              </div>
              {(canRecord || canCorrect) && (
                <div className="mt-3">
                  <MatchGamesPanel
                    matchId={m.id}
                    entrantAName={entrantName(m.entrantAId)}
                    entrantBName={entrantName(m.entrantBId)}
                    games={m.games}
                    winnerId={m.winnerId}
                    canRecord={canRecord}
                    canCorrect={canCorrect}
                  />
                </div>
              )}
              {canRecord && !m.winnerId && m.entrantBId && (
                <div className="mt-3">
                  <ForfeitButton
                    matchId={m.id}
                    entrantAId={m.entrantAId}
                    entrantAName={entrantName(m.entrantAId)}
                    entrantBId={m.entrantBId}
                    entrantBName={entrantName(m.entrantBId)}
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
                <Card key={`group-${round}`}>
                  <CardHeader>
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Group · Round {round}
                    </span>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-col gap-3">
                      {roundMatches.map(renderMatch)}
                      {mode === "all" && restingEntrants.length > 0 && (
                        <p className="text-sm text-muted-foreground">
                          Rest round ·{" "}
                          {restingEntrants
                            .map((entrant) => entrantName(entrant.id))
                            .join(", ")}
                        </p>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            <Card>
              <CardHeader>
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Standings
                </span>
              </CardHeader>
              <CardContent>
                <StandingsTable rows={standings} entrantName={entrantName} />
              </CardContent>
            </Card>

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
                <Card key={`knockout-${round}`}>
                  <CardHeader>
                    <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Knockout · Round {round}
                    </span>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-col gap-3">
                      {roundMatches.map(renderMatch)}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </>
        );
      })()}
    </main>
  );
}
