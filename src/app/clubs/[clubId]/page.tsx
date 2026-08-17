import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { listClubsForUser } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import ClubSwitcher from "./ClubSwitcher";
import LogoutButton from "@/app/LogoutButton";
import PromoteButton from "./PromoteButton";
import RemoveMemberButton from "./RemoveMemberButton";
import LeaveClubButton from "./LeaveClubButton";
import EditSkillLevelForm from "./EditSkillLevelForm";
import RegenerateInviteCodeButton from "./RegenerateInviteCodeButton";
import DeleteClubButton from "./DeleteClubButton";

const MIN_ACTIVE_MEMBERS = 4;

export default async function ClubDashboardPage({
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

  const [otherClubs, tournaments] = await Promise.all([
    listClubsForUser(user.id),
    listTournamentsForClub(club.id),
  ]);

  const visibleMembers = club.memberships.filter((m) => m.status !== "REMOVED");
  const activeCount = visibleMembers.filter((m) => m.status === "ACTIVE").length;

  return (
    <div className="page-shell">
      <div className="card">
        <div className="header-row">
          <h1>{club.name}</h1>
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
            {otherClubs.length > 1 && (
              <ClubSwitcher clubs={otherClubs} currentClubId={club.id} />
            )}
            <LogoutButton />
          </div>
        </div>
        {myMembership.role === "ADMIN" && (
          <div className="invite-code">
            Invite code: <strong>{club.inviteCode}</strong>
            <RegenerateInviteCodeButton clubId={club.id} />
          </div>
        )}
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap" }}>
          <Link href="/" className="back-link">
            ← All your clubs
          </Link>
          <Link href={`/clubs/${club.id}/leaderboard`} className="back-link">
            Leaderboard →
          </Link>
        </div>
        {myMembership.role === "ADMIN" && (
          <div style={{ marginTop: "0.25rem" }}>
            <DeleteClubButton clubId={club.id} />
          </div>
        )}
      </div>

      <div className="card">
        <span className="section-label">§01 · MEMBERS ({visibleMembers.length})</span>
        <ul className="member-list">
          {visibleMembers.map((m) => {
            const canEditSkill =
              m.status === "ACTIVE" &&
              (m.userId === user.id || myMembership.role === "ADMIN");
            return (
              <li key={m.id} className="member-row" style={{ flexDirection: "column", alignItems: "stretch", gap: "0.4rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ color: "#fff", fontSize: "0.875rem" }}>{m.name}</span>
                  <span style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                    <span className="badge">
                      {m.role} · {m.status}
                      {m.skillLevel ? ` · skill ${m.skillLevel}` : ""}
                    </span>
                    {myMembership.role === "ADMIN" &&
                      m.role !== "ADMIN" &&
                      m.status === "ACTIVE" && (
                        <PromoteButton clubId={club.id} membershipId={m.id} />
                      )}
                    {myMembership.role === "ADMIN" && m.role !== "ADMIN" && (
                      <RemoveMemberButton clubId={club.id} membershipId={m.id} />
                    )}
                  </span>
                </div>
                {canEditSkill && (
                  <details>
                    <summary className="muted">Edit skill level</summary>
                    <EditSkillLevelForm
                      membershipId={m.id}
                      currentSkillLevel={m.skillLevel ?? 3}
                    />
                  </details>
                )}
              </li>
            );
          })}
        </ul>
        {myMembership.role !== "ADMIN" && (
          <LeaveClubButton clubId={club.id} />
        )}
      </div>

      <div className="card">
        <div className="header-row" style={{ alignItems: "center" }}>
          <span className="section-label">§02 · TOURNAMENTS</span>
          {activeCount >= MIN_ACTIVE_MEMBERS ? (
            <Link href={`/clubs/${club.id}/tournaments/new`} className="button" style={{ padding: "0.45rem 0.75rem" }}>
              Create tournament
            </Link>
          ) : (
            <span className="muted">
              {activeCount}/{MIN_ACTIVE_MEMBERS} active members needed
            </span>
          )}
        </div>
        {tournaments.length === 0 ? (
          <p className="muted">No tournaments yet.</p>
        ) : (
          <ul className="member-list">
            {tournaments.map((t) => (
              <li key={t.id} className="member-row">
                <Link href={`/clubs/${club.id}/tournaments/${t.id}`} className="mono" style={{ color: "#fff", fontSize: "0.8125rem", letterSpacing: "0.03em" }}>
                  {t.format}
                  {t.teamSize ? ` (teams of ${t.teamSize})` : ""}
                </Link>
                <span className={t.status === "ACTIVE" ? "badge badge-success" : "badge"}>
                  {t.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
