import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { ensureActiveClub } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";

const MIN_ACTIVE_MEMBERS = 4;

export default async function ClubTournamentsPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const club = await getClubDetail(clubId);
  if (!club) notFound();

  const myMembership = club.memberships.find(
    (m) => m.userId === user.id && m.status !== "REMOVED",
  );
  if (!myMembership) {
    return (
      <div className="page-shell">
        <div className="card">
          <h1>{club.name}</h1>
          <p className="error-text">You are not a member of this club.</p>
        </div>
      </div>
    );
  }
  if (myMembership.status === "PENDING") {
    redirect(`/onboarding/${myMembership.id}`);
  }

  await ensureActiveClub(user.id, club.id);

  const activeCount = club.memberships.filter((m) => m.status === "ACTIVE").length;
  const canCreate =
    myMembership.status === "ACTIVE" &&
    myMembership.role === "ADMIN" &&
    activeCount >= MIN_ACTIVE_MEMBERS;

  const tournaments = await listTournamentsForClub(clubId);

  return (
    <div className="page-shell">
      <div className="card">
        <div className="header-row">
          <div>
            <h1>Tournaments</h1>
            <p className="muted" style={{ marginTop: "0.25rem" }}>
              {club.name}
            </p>
          </div>
          {canCreate ? (
            <Link
              href={`/clubs/${clubId}/tournaments/new`}
              className="button"
              style={{ padding: "0.45rem 0.75rem" }}
            >
              Create tournament
            </Link>
          ) : myMembership.status === "ACTIVE" && myMembership.role === "ADMIN" ? (
            <span className="muted" style={{ fontSize: "0.75rem" }}>
              {activeCount}/{MIN_ACTIVE_MEMBERS} active members needed
            </span>
          ) : null}
        </div>
      </div>

      {tournaments.length === 0 ? (
        <div className="card">
          <p className="muted">No tournaments yet.</p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {tournaments.map((t) => (
            <div
              key={t.id}
              className={`tournament-card${
                t.status === "COMPLETED" || t.status === "CANCELLED" ? " completed" : ""
              }`}
            >
              <div>
                <div className="tournament-card-title">{t.title}</div>
                <div className="muted" style={{ fontSize: "0.75rem", marginTop: "0.25rem" }}>
                  {t.format}
                  {t.teamSize ? ` · teams of ${t.teamSize}` : ""} · {t._count.entrants} entrants
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
                <span className={t.status === "ACTIVE" ? "badge badge-success" : "badge"}>
                  {t.status}
                </span>
                <Link
                  href={
                    t.status === "ENROLLING"
                      ? `/clubs/${clubId}/tournaments/${t.id}`
                      : `/matches?clubId=${clubId}&tournamentId=${t.id}`
                  }
                  className="button"
                  style={{ padding: "0.5rem 0.9rem" }}
                >
                  {t.status === "ENROLLING" ? "Enroll / manage" : "Matches"}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
