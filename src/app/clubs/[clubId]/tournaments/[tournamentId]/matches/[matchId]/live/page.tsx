import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { getLiveMatch } from "@/server/tournaments/liveScoreService";
import LiveScoringClient from "./LiveScoringClient";

export default async function LiveScoringPage({
  params,
}: {
  params: Promise<{ clubId: string; tournamentId: string; matchId: string }>;
}) {
  const { clubId, tournamentId, matchId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const [tournament, club] = await Promise.all([
    getTournamentById(tournamentId),
    getClubDetail(clubId),
  ]);
  if (!tournament || tournament.clubId !== clubId || !club) notFound();

  const match = tournament.matches.find((m) => m.id === matchId);
  if (!match) notFound();

  const isAdmin = club.memberships.some(
    (m) => m.userId === user.id && m.role === "ADMIN",
  );
  const isParticipant = (entrantId: string | null) => {
    if (!entrantId) return false;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.some((m) => m.userId === user.id) ?? false;
  };
  const canScore =
    isAdmin || isParticipant(match.entrantAId) || isParticipant(match.entrantBId);
  if (!canScore) notFound();

  const live = await getLiveMatch(matchId);

  return (
    <div className="page-shell">
      <div className="card">
        <div className="header-row">
          <Link href={`/clubs/${clubId}/tournaments/${tournamentId}`} className="back-link">
            ← Back to bracket
          </Link>
          {!live.locked && (
            <span className="live-indicator">
              <span className="live-dot" />
              LIVE
            </span>
          )}
        </div>
        <span className="section-label">
          §01 · {tournament.format} · ROUND {match.round}
        </span>
      </div>

      <LiveScoringClient matchId={matchId} initial={live} />
    </div>
  );
}
