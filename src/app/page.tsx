import Link from "next/link";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import LogoutButton from "./LogoutButton";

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

  return (
    <div className="page-shell">
      <div className="card">
        <div className="header-row">
          <div>
            <span className="micro-label">HIT-A-SMASH</span>
            <h1 style={{ marginTop: "0.375rem" }}>Welcome, {user.name}</h1>
          </div>
          <LogoutButton />
        </div>
        <div className="action-row">
          <Link href="/clubs/new" className="button">
            Create a club
          </Link>
          <Link href="/clubs/join" className="button button-secondary">
            Join a club
          </Link>
        </div>
      </div>

      {clubs.length > 0 && (
        <div className="card">
          <span className="section-label">§01 · YOUR CLUBS</span>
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
        </div>
      )}
    </div>
  );
}
