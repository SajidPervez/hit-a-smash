import Link from "next/link";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import LeaderboardPreview from "./LeaderboardPreview";
import LoginForm from "./login/LoginForm";

export default async function Home() {
  const user = await getCurrentUserFromCookies();

  if (!user) {
    return <LoginForm />;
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
  const featuredTournament = activeTournaments[0] ?? tournaments[0] ?? null;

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
        clubName={activeClub.name}
        rowsByFormat={{
          SINGLES: singles.filter((row) => row.wins + row.losses > 0),
          DOUBLES: doubles.filter((row) => row.wins + row.losses > 0),
          TEAM: team.filter((row) => row.wins + row.losses > 0),
        }}
      />

      <div className="card">
        <div className="header-row" style={{ alignItems: "baseline" }}>
          <span className="section-label">
            §02 · {featuredTournament?.status === "ACTIVE" ? "ACTIVE" : "LATEST"} TOURNAMENT
          </span>
          <Link
            href={`/clubs/${activeClub.id}/tournaments`}
            className="mono"
            style={{ fontSize: "0.625rem", color: "var(--accent)" }}
          >
            TOURNAMENTS →
          </Link>
        </div>
        {featuredTournament ? (
          <Link
            href={`/clubs/${activeClub.id}/tournaments/${featuredTournament.id}`}
            className="tournament-card"
          >
            <span className="tournament-card-title">
              {featuredTournament.format}
              {featuredTournament.teamSize
                ? ` (teams of ${featuredTournament.teamSize})`
                : ""}
            </span>
            <span
              className={
                featuredTournament.status === "ACTIVE"
                  ? "badge badge-success"
                  : "badge"
              }
            >
              {featuredTournament.status}
            </span>
          </Link>
        ) : (
          <div className="empty-state">
            <p className="empty-state-title">No tournaments yet</p>
            <p className="empty-state-subtitle">
              Your club&apos;s tournaments will appear here
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
