import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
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
    <div className="page-shell">
      <BracketLiveRefresh />
      <div className="card">
        <Link
          href={`/matches?clubId=${clubId}&tournamentId=${tournamentId}`}
          className="back-link"
        >
          ← Matches
        </Link>
        <div className="header-row" style={{ alignItems: "baseline" }}>
          <div>
            <span className="section-label">BRACKET · {club.name.toUpperCase()}</span>
            <h1>{formatLabel(tournament.format)} Knockout</h1>
          </div>
          <span className={tournament.status === "ACTIVE" ? "badge badge-success" : "badge"}>
            {tournament.status}
          </span>
        </div>
        <p className="muted">Updates automatically as results are recorded.</p>
      </div>

      <div className="card bracket-card">
        <BracketBoard rounds={rounds} />
      </div>
    </div>
  );
}
