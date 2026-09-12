import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import {
  getEffectiveActiveClub,
  listClubsForUser,
} from "@/server/membership/membershipService";
import {
  getTournamentById,
  listTournamentsForClub,
} from "@/server/tournaments/tournamentService";
import MatchGamesPanel from "../clubs/[clubId]/tournaments/[tournamentId]/MatchGamesPanel";
import ScoreEntryForm from "../clubs/[clubId]/tournaments/[tournamentId]/ScoreEntryForm";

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
      <div className="page-shell">
        <div className="card empty-state-card">
          <span className="section-label">MATCHES</span>
          <h1>No club selected</h1>
          <p className="muted">Join a club before opening tournament matches.</p>
          <Link href="/clubs" className="button">
            Browse clubs
          </Link>
        </div>
      </div>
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
      <div className="page-shell">
        <div className="card">
          <span className="section-label">MATCHES · {club.name.toUpperCase()}</span>
          <h1>Choose a tournament</h1>
          <p className="muted">
            Open a tournament to see the current round and your matches.
          </p>
        </div>

        {tournaments.length === 0 ? (
          <div className="card empty-state-card">
            <p className="empty-state-title">No tournaments yet</p>
            <p className="empty-state-subtitle">
              Your club&apos;s matches will appear after a tournament is created.
            </p>
            <Link href={`/clubs/${club.id}/tournaments`} className="button">
              Open tournaments
            </Link>
          </div>
        ) : (
          <div className="card-grid">
            {tournaments.map((summary) => (
              <Link
                key={summary.id}
                href={`/matches?clubId=${club.id}&tournamentId=${summary.id}`}
                className="tournament-card"
              >
                <span className="tournament-card-title">
                  {formatLabel(summary.format)}
                  {summary.teamSize ? ` · teams of ${summary.teamSize}` : ""}
                </span>
                <span
                  className={
                    summary.status === "ACTIVE"
                      ? "badge badge-success"
                      : "badge"
                  }
                >
                  {summary.status}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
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
    <div className="page-shell">
      <div className="card">
        <Link href={`/clubs/${club.id}/tournaments`} className="back-link">
          ← Tournaments
        </Link>
        <div className="header-row" style={{ alignItems: "baseline" }}>
          <div>
            <span className="section-label">MATCHES · {club.name.toUpperCase()}</span>
            <h1>{formatLabel(tournament.format)}</h1>
          </div>
          <div className="matches-header-actions">
            <span className={tournament.status === "ACTIVE" ? "badge badge-success" : "badge"}>
              {tournament.status}
            </span>
            <Link
              href={`/clubs/${club.id}/tournaments/${tournament.id}/bracket`}
              className="button button-secondary"
            >
              View bracket
            </Link>
          </div>
        </div>
        <div className="tab-row" role="tablist" aria-label="Match views">
          <Link
            href={`/matches?${queryBase}&view=mine`}
            className={`tab-link${selectedView === "mine" ? " active" : ""}`}
            role="tab"
            aria-selected={selectedView === "mine"}
          >
            My Matches
          </Link>
          <Link
            href={`/matches?${queryBase}&view=all`}
            className={`tab-link${selectedView === "all" ? " active" : ""}`}
            role="tab"
            aria-selected={selectedView === "all"}
          >
            All Matches
          </Link>
        </div>
      </div>

      <div className="card">
        <span className="section-label">
          {currentStage === "GROUP" ? "GROUP" : "ROUND"} {currentRound ?? "—"}
        </span>
        {currentRoundMatches.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state-title">
              {selectedView === "mine" ? "No matches for you this round" : "No matches this round"}
            </p>
            <p className="empty-state-subtitle">
              {tournament.status === "ENROLLING"
                ? "Matches appear after the tournament is finalized"
                : "The next round will appear when this one is complete"}
            </p>
          </div>
        ) : (
          <div className="match-list">
            {currentRoundMatches.map((match) => {
              const participant = matchHasUser(match);
              const canRecord = participant && tournament.status === "ACTIVE";
              const canCorrect = participant && tournament.status === "ACTIVE";
              return (
                <article key={match.id} className="match-box">
                  <div className="match-line">
                    <span>{entrantName(match.entrantAId)}</span>
                    {match.scoreA !== null && <span>({match.scoreA})</span>}
                  </div>
                  <div className="match-line secondary">
                    <span>
                      vs {entrantName(match.entrantBId)}
                      {match.scoreB !== null && ` (${match.scoreB})`}
                    </span>
                    {match.winnerId && (
                      <span className="badge badge-accent">
                        WINNER: {entrantName(match.winnerId).toUpperCase()}
                      </span>
                    )}
                  </div>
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
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
