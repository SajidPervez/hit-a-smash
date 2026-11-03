import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { isBestOf3Match } from "@/server/tournaments/matchFormat";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import LiveBadge from "@/components/LiveBadge";
import { assignEntrantBadges, formatEntrantLabel } from "@/lib/entrantColors";
import { roundLabel } from "@/lib/rounds";
import BracketBoard from "./BracketBoard";
import BracketLiveRefresh from "./BracketLiveRefresh";

function formatLabel(format: string) {
  if (format === "DOUBLES") return "Doubles";
  if (format === "TEAM") return "Teams";
  return "Singles";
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
    return entrant ? formatEntrantLabel(entrant.members, entrant.name) : "Unknown";
  };
  const badgesByEntrant = assignEntrantBadges(tournament.entrants);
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
    const label = roundLabel(matchesForRound.length);
    return {
      round,
      label,
      matches: matchesForRound.map((match) => {
        // Best-of-3 brackets show games won; single-game shows the score.
        const gameScore = (side: "A" | "B") => {
          const firstGame = match.games[0];
          return firstGame
            ? side === "A"
              ? firstGame.scoreA
              : firstGame.scoreB
            : null;
        };
        const gamesWon = (side: "A" | "B") =>
          match.games.filter((game) => game.winnerSide === side).length;
        return {
          id: match.id,
          entrantAName: entrantName(match.entrantAId),
          entrantBName: entrantName(match.entrantBId),
          badgeA: match.entrantAId
            ? badgesByEntrant.get(match.entrantAId)
            : undefined,
          badgeB: match.entrantBId
            ? badgesByEntrant.get(match.entrantBId)
            : undefined,
          scoreA:
            match.stage === null
              ? match.scoreA
              : isBestOf3Match(tournament, match.stage)
                ? gamesWon("A")
                : gameScore("A"),
          scoreB:
            match.stage === null
              ? match.scoreB
              : isBestOf3Match(tournament, match.stage)
                ? gamesWon("B")
                : gameScore("B"),
          winnerName: match.winnerId ? entrantName(match.winnerId) : null,
        };
      }),
    };
  });

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <BracketLiveRefresh />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Link
                  href={`/matches?clubId=${clubId}&tournamentId=${tournamentId}`}
                  className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeftIcon className="size-4" />
                  Matches
                </Link>
                <span className="eyebrow mt-3 block text-primary">
                  {club.name} · KNOCKOUT
                </span>
                <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight">
                  {formatLabel(tournament.format)} Knockout
                </h1>
              </div>
              {tournament.status === "ACTIVE" ? (
                <LiveBadge />
              ) : (
                <Badge variant="secondary">{tournament.status}</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Updates automatically as results are recorded.
            </p>
          </CardHeader>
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
