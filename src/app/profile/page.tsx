import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import EditSkillLevelForm from "../clubs/[clubId]/EditSkillLevelForm";

export default async function ProfilePage() {
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const clubs = await listClubsForUser(user.id);
  const activeClub = clubs.find((c) => c.id === user.activeClubId) ?? clubs[0] ?? null;

  const stats = activeClub
    ? (await getClubLeaderboard(activeClub.id)).find(
        (r) => r.membershipId === activeClub.membershipId,
      )
    : null;

  return (
    <div className="page-shell">
      <div className="card">
        <span className="micro-label">HIT-A-SMASH</span>
        <h1 style={{ marginTop: "0.375rem" }}>{user.name}</h1>
        <p className="muted">{user.email}</p>
      </div>

      <div className="card">
        <span className="section-label">§01 · CLUB MEMBERSHIPS ({clubs.length})</span>
        {clubs.length === 0 ? (
          <p className="muted">You haven&apos;t joined a club yet.</p>
        ) : (
          <ul className="member-list">
            {clubs.map((club) => (
              <li key={club.id} className="member-row profile-membership-row">
                <div className="profile-membership-main">
                  <span style={{ color: "#fff", fontWeight: 600 }}>{club.name}</span>
                  <span className={club.role === "ADMIN" ? "badge badge-accent" : "badge"}>
                    {club.role} · {club.status}
                    {club.skillLevel ? ` · skill ${club.skillLevel}` : ""}
                  </span>
                </div>
                {club.status === "ACTIVE" && (
                  <details className="profile-skill-editor">
                    <summary>Update skill level</summary>
                    <EditSkillLevelForm
                      membershipId={club.membershipId}
                      currentSkillLevel={club.skillLevel ?? 3}
                    />
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {activeClub && stats && (
        <div className="card">
          <span className="section-label">
            §02 · {activeClub.name.toUpperCase()} · ALL-TIME
          </span>
          <div className="stat-row">
            <div className="stat-tile">
              <div className="stat-tile-value">{stats.wins + stats.losses}</div>
              <div className="stat-tile-label">MATCHES</div>
            </div>
            <div className="stat-tile">
              <div className="stat-tile-value accent">
                {stats.wins}–{stats.losses}
              </div>
              <div className="stat-tile-label">W–L</div>
            </div>
            <div className="stat-tile">
              <div className="stat-tile-value">
                {stats.winPct === null ? "—" : `${stats.winPct}%`}
              </div>
              <div className="stat-tile-label">WIN%</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
