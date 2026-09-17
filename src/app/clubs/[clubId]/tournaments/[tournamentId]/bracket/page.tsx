import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import BracketBoard from "./BracketBoard";
import BracketLiveRefresh from "./BracketLiveRefresh";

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

export default async function BracketPage({
  params,
}: {
  params: Promise<{ clubId: string; tournamentId: string }>;
}) {
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const { clubId, tournamentId } = await params;
  const [club, tournament] = await Promise.all([
    getClubDetail(clubId),
    getTournamentById(tournamentId),
  ]);
  if (!club || !tournament || tournament.clubId !== clubId) notFound();

  const membership = club.memberships.find((member) => member.userId === user.id);
  if (!membership || membership.status === "REMOVED") notFound();
  if (membership.status === "PENDING") redirect(`/onboarding/${membership.id}`);

  const entrantName = (entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const entrant = tournament.entrants.find((candidate) => candidate.id === entrantId);
    return entrant?.members.map((member) => member.name).join(" & ") ?? "Unknown";
  };
  const bracketMatches = tournament.matches.filter((match) =>
    tournament.structure === "SINGLE_ELIMINATION"
      ? match.stage === null
      : match.stage === "KNOCKOUT",
  );
  const roundNumbers = [...new Set(bracketMatches.map((match) => match.round))].sort(
    (a, b) => a - b,
  );
  const rounds = roundNumbers.map((round) => {
    const matchesForRound = bracketMatches.filter(
      (match) => match.round === round,
    );
    const label =
      matchesForRound.length === 1
        ? "Final"
        : matchesForRound.length === 2
          ? "Semifinal"
          : `Round ${round}`;
    return {
      round,
      label,
      matches: matchesForRound.map((match) => ({
        id: match.id,
        entrantAName: entrantName(match.entrantAId),
        entrantBName: entrantName(match.entrantBId),
        scoreA:
          match.stage === null
            ? match.scoreA
            : match.games.filter((game) => game.winnerSide === "A").length,
        scoreB:
          match.stage === null
            ? match.scoreB
            : match.games.filter((game) => game.winnerSide === "B").length,
        winnerName: match.winnerId ? entrantName(match.winnerId) : null,
      })),
    };
  });

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6">
      <BracketLiveRefresh />
      <div className="flex flex-col gap-6">
        <Card>
          <CardContent className="flex flex-col gap-3">
            <Link
              href={`/matches?clubId=${clubId}&tournamentId=${tournamentId}`}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <ArrowLeftIcon className="size-4" />
              Matches
            </Link>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Bracket · {club.name}
                </span>
                <h1 className="font-heading text-xl font-semibold">
                  {formatLabel(tournament.format)} Knockout
                </h1>
              </div>
              <Badge variant="outline" className={statusBadgeClass(tournament.status)}>
                {tournament.status}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Updates automatically as results are recorded.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <BracketBoard rounds={rounds} />
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
