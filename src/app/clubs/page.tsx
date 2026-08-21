import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";

export default async function ClubsIndexPage() {
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const clubs = await listClubsForUser(user.id);

  return (
    <div className="page-shell">
      <div className="card">
        <h1>Clubs</h1>
        <div className="action-row">
          <Link href="/clubs/new" className="button">
            Create a club
          </Link>
          <Link href="/clubs/join" className="button button-secondary">
            Join a club
          </Link>
        </div>
      </div>

      <div className="card">
        <span className="section-label">§01 · YOUR CLUBS ({clubs.length})</span>
        {clubs.length === 0 ? (
          <p className="muted">You haven&apos;t joined a club yet.</p>
        ) : (
          <ul className="member-list">
            {clubs.map((club) => (
              <li key={club.id} className="member-row">
                <Link href={`/clubs/${club.id}`} style={{ color: "#fff", fontWeight: 600 }}>
                  {club.name}
                </Link>
                <span className={club.role === "ADMIN" ? "badge badge-accent" : "badge"}>
                  {club.role} · {club.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
