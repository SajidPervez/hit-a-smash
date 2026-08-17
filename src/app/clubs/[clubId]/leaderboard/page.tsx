import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const club = await getClubDetail(clubId);
  if (!club) notFound();

  const isMember = club.memberships.some(
    (m) => m.userId === user.id && m.status !== "REMOVED",
  );
  if (!isMember) notFound();

  const rows = await getClubLeaderboard(clubId);

  return (
    <div className="page-shell">
      <div className="card">
        <Link href={`/clubs/${clubId}`} className="back-link">
          ← Back to club
        </Link>
        <h1 style={{ marginTop: "0.5rem" }}>Leaderboard</h1>
        <span className="section-label" style={{ marginTop: "-0.5rem" }}>
          §01 · ALL-TIME · {club.name.toUpperCase()}
        </span>

        <div>
          <div className="leaderboard-row header">
            <span>#</span>
            <span>MEMBER</span>
            <span>W</span>
            <span>L</span>
            <span>WIN%</span>
          </div>
          {rows.length === 0 && <p className="muted">No matches played yet.</p>}
          {rows.map((r, i) => (
            <div
              key={r.membershipId}
              className={`leaderboard-row${i === 0 && r.wins > 0 ? " rank-1" : ""}`}
              style={i > 0 ? { color: `rgba(255,255,255,${Math.max(0.3, 0.7 - i * 0.08)})` } : undefined}
            >
              <span>{i + 1}</span>
              <span>{r.name}</span>
              <span>{r.wins}</span>
              <span>{r.losses}</span>
              <span>{r.winPct === null ? "—" : `${r.winPct}%`}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
