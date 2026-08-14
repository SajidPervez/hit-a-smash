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
          <h1>Hit-a-Smash</h1>
          <p className="muted">
            Run badminton club tournaments — singles, doubles, or team, with
            balanced pairings based on skill level.
          </p>
          <div className="card-grid">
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
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <h1>Welcome, {user.name}</h1>
          <LogoutButton />
        </div>
        <div className="card-grid">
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
          <h2>Your clubs</h2>
          <ul className="member-list">
            {clubs.map((club) => (
              <li key={club.id} className="member-row">
                <Link href={`/clubs/${club.id}`}>{club.name}</Link>
                <span className="badge">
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
