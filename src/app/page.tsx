import Link from "next/link";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import LeaderboardPreview from "./LeaderboardPreview";

export default async function Home() {
  const user = await getCurrentUserFromCookies();

  if (!user) {
    return (
      <div className="page-shell">
        <div className="card">
          <span className="micro-label">HIT-A-SMASH</span>
          <h1 style={{ marginTop: "0.25rem" }}>Hit-a-Smash</h1>
          <p className="muted">
            Run badminton club tournaments — singles, doubles, or team, with
            balanced pairings based on skill level.
          </p>
          <div className="action-row">
            <Link href="/signup" className="button">
              Sign up
            </Link>
            <Link href="/login" className="button button-secondary">
              Log in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const clubs = await listClubsForUser(user.id);

  if (clubs.length === 0) {
    return (
      <div className="page-shell">
        <div className="card">
          <span className="micro-label">HIT-A-SMASH</span>
          <h1 style={{ marginTop: "0.375rem" }}>Welcome, {user.name}</h1>
          <p className="muted">You haven&apos;t joined a club yet.</p>
          <div className="action-row">
            <Link href="/clubs/new" className="button">
              Create a club
            </Link>
            <Link href="/clubs/join" className="button button-secondary">
              Join a club
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeClub = clubs.find((c) => c.id === user.activeClubId) ?? clubs[0];

  const [tournaments, singles, doubles, team] = await Promise.all([
    listTournamentsForClub(activeClub.id),
    getClubLeaderboard(activeClub.id, "SINGLES"),
    getClubLeaderboard(activeClub.id, "DOUBLES"),
    getClubLeaderboard(activeClub.id, "TEAM"),
  ]);
  const activeTournaments = tournaments.filter((t) => t.status === "ACTIVE");

  return (
    <div className="page-shell">
      <div className="card">
        <div className="header-row">
          <div>
            <span className="micro-label">HIT-A-SMASH</span>
            <h1 style={{ marginTop: "0.375rem" }}>Welcome, {user.name}</h1>
          </div>
          {activeClub.skillLevel != null && (
            <span className="badge" style={{ marginTop: "0.25rem" }}>
              SKILL {activeClub.skillLevel}
            </span>
          )}
        </div>
      </div>

      <LeaderboardPreview
        clubId={activeClub.id}
        clubName={activeClub.name}
        rowsByFormat={{ SINGLES: singles, DOUBLES: doubles, TEAM: team }}
      />

      <div className="card">
        <span className="section-label">§02 · TOURNAMENTS</span>
        {activeTournaments.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state-title">No tournaments in progress</p>
            <p className="empty-state-subtitle">
              Check back once your club starts one
            </p>
          </div>
        ) : (
          <ul className="member-list">
            {activeTournaments.map((t) => (
              <li key={t.id} className="member-row">
                <Link
                  href={`/clubs/${activeClub.id}/tournaments/${t.id}`}
                  className="mono"
                  style={{ color: "#fff", fontSize: "0.8125rem", letterSpacing: "0.03em" }}
                >
                  {t.format}
                  {t.teamSize ? ` (teams of ${t.teamSize})` : ""}
                </Link>
                <span className="badge badge-success">ACTIVE</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
