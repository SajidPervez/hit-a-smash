import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { ensureActiveClub } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import PromoteButton from "./PromoteButton";
import RemoveMemberButton from "./RemoveMemberButton";
import LeaveClubButton from "./LeaveClubButton";
import EditSkillLevelForm from "./EditSkillLevelForm";
import RegenerateInviteCodeButton from "./RegenerateInviteCodeButton";
import DeleteClubButton from "./DeleteClubButton";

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

  await ensureActiveClub(user.id, club.id);

  const tournaments = await listTournamentsForClub(club.id);

  const visibleMembers = club.memberships.filter((m) => m.status !== "REMOVED");
  const activeTournamentCount = tournaments.filter((t) => t.status === "ACTIVE").length;

  return (
    <div className="page-shell">
      <div className="card">
        <h1>{club.name}</h1>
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
        <span className="section-label">§02 · CLUB INFO</span>
        {myMembership.role === "ADMIN" && (
          <div className="invite-code">
            Invite code: <strong>{club.inviteCode}</strong>
            <RegenerateInviteCodeButton clubId={club.id} />
            <span className="mono" style={{ fontSize: "0.5625rem", color: "rgba(255,255,255,.3)", letterSpacing: "0.04em" }}>
              ADMIN ONLY
            </span>
          </div>
        )}
        <div className="stat-row">
          <div className="stat-tile">
            <div className="stat-tile-value">{visibleMembers.length}</div>
            <div className="stat-tile-label">MEMBERS</div>
          </div>
          <div className="stat-tile">
            <div className="stat-tile-value accent">{activeTournamentCount}</div>
            <div className="stat-tile-label">
              ACTIVE TOURNAMENT{activeTournamentCount === 1 ? "" : "S"}
            </div>
          </div>
        </div>
        <Link href={`/clubs/${club.id}/tournaments`} className="back-link">
          Tournaments →
        </Link>
        {myMembership.role === "ADMIN" && <DeleteClubButton clubId={club.id} />}
      </div>
    </div>
  );
}
