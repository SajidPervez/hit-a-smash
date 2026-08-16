import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import ScoreEntryForm from "./ScoreEntryForm";
import CancelTournamentButton from "./CancelTournamentButton";

export default async function TournamentPage({
  params,
}: {
  params: Promise<{ clubId: string; tournamentId: string }>;
}) {
  const { clubId, tournamentId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const [tournament, club] = await Promise.all([
    getTournamentById(tournamentId),
    getClubDetail(clubId),
  ]);
  if (!tournament || tournament.clubId !== clubId || !club) notFound();

  const isAdmin = club.memberships.some(
    (m) => m.userId === user.id && m.role === "ADMIN",
  );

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

  const rounds = [...new Set(tournament.matches.map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  const finalMatch = tournament.matches[tournament.matches.length - 1];

  return (
    <div className="page-shell">
      <div className="card">
        <Link href={`/clubs/${clubId}`} className="muted">
          ← Back to club
        </Link>
        <h1>
          {tournament.format}
          {tournament.teamSize ? ` (teams of ${tournament.teamSize})` : ""}
        </h1>
        <span className="badge">{tournament.status}</span>
        {tournament.status === "COMPLETED" && finalMatch?.winnerId && (
          <p>
            🏆 Champion: <strong>{entrantName(finalMatch.winnerId)}</strong>
          </p>
        )}
        {isAdmin && tournament.status === "ACTIVE" && (
          <div>
            <CancelTournamentButton tournamentId={tournament.id} />
          </div>
        )}
      </div>

      <div className="card">
        <h2>Entrants</h2>
        <ul className="member-list">
          {tournament.entrants.map((e) => (
            <li key={e.id} className="member-row">
              <span>{e.members.map((m) => m.name).join(" & ")}</span>
              <span className="badge">avg skill {e.avgSkill.toFixed(1)}</span>
            </li>
          ))}
        </ul>
      </div>

      {rounds.map((round) => (
        <div className="card" key={round}>
          <h2>Round {round}</h2>
          <ul className="member-list">
            {tournament.matches
              .filter((m) => m.round === round)
              .map((m) => {
                const isEligible =
                  m.entrantBId !== null &&
                  (isAdmin ||
                    isParticipant(m.entrantAId) ||
                    isParticipant(m.entrantBId));
                const isActive = tournament.status === "ACTIVE";
                const canRecord = isEligible && isActive && !m.winnerId;
                const canCorrect = isEligible && isActive && !!m.winnerId;
                return (
                  <li key={m.id} className="member-row" style={{ flexDirection: "column", alignItems: "stretch", gap: "0.5rem" }}>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>
                        {entrantName(m.entrantAId)}
                        {m.scoreA !== null ? ` (${m.scoreA})` : ""} vs{" "}
                        {entrantName(m.entrantBId)}
                        {m.scoreB !== null ? ` (${m.scoreB})` : ""}
                      </span>
                      {m.winnerId && (
                        <span className="badge">
                          winner: {entrantName(m.winnerId)}
                        </span>
                      )}
                    </div>
                    {canRecord && (
                      <ScoreEntryForm
                        matchId={m.id}
                        entrantAName={entrantName(m.entrantAId)}
                        entrantBName={entrantName(m.entrantBId)}
                      />
                    )}
                    {canCorrect && (
                      <details>
                        <summary className="muted">Edit result</summary>
                        <ScoreEntryForm
                          matchId={m.id}
                          entrantAName={entrantName(m.entrantAId)}
                          entrantBName={entrantName(m.entrantBId)}
                          mode="correct"
                          initialScoreA={m.scoreA ?? undefined}
                          initialScoreB={m.scoreB ?? undefined}
                        />
                      </details>
                    )}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
    </div>
  );
}
