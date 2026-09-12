"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type EnrolledMember = {
  membershipId: string;
  name: string;
  enrolledByAdmin: boolean;
};

type ActiveMember = {
  membershipId: string;
  name: string;
};

export default function EnrollmentPanel({
  tournamentId,
  enrolled,
  notEnrolled,
  isAdmin,
  currentMembershipId,
  minimumEnrollmentCount = 4,
}: {
  tournamentId: string;
  enrolled: EnrolledMember[];
  notEnrolled: ActiveMember[];
  isAdmin: boolean;
  currentMembershipId: string | null;
  minimumEnrollmentCount?: number;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const rosterReady = enrolled.length >= minimumEnrollmentCount;
  const allActiveMembersEnrolled = notEnrolled.length === 0;
  const iAmEnrolled =
    currentMembershipId !== null &&
    enrolled.some((e) => e.membershipId === currentMembershipId);

  async function enroll(membershipId?: string) {
    setError(null);
    setPendingId(membershipId ?? "self");
    const response = await fetch(
      `/api/tournaments/${tournamentId}/enrollments`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(membershipId ? { membershipId } : {}),
      },
    );
    setPendingId(null);
    if (!response.ok) {
      const body = await response.json();
      setError(typeof body.error === "string" ? body.error : "Could not enroll");
      return;
    }
    router.refresh();
  }

  async function unenroll(membershipId: string) {
    setError(null);
    setPendingId(membershipId);
    const response = await fetch(
      `/api/tournaments/${tournamentId}/enrollments/${membershipId}`,
      { method: "DELETE" },
    );
    setPendingId(null);
    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not remove",
      );
      return;
    }
    router.refresh();
  }

  function focusFinalizeSection() {
    document
      .getElementById("finalize-tournament")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="card">

      <span className="section-label">§01 · ENROLLMENT</span>
      <div className="header-row" style={{ marginTop: "0.75rem" }}>
        <span className="muted">ROSTER</span>
        <span>{enrolled.length} enrolled</span>
      </div>

      {enrolled.length === 0 ? (
        <p className="muted">No one enrolled yet.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
          {enrolled.map((e) => (
            <div key={e.membershipId} className="header-row">
              <span>
                {e.name}
                {e.enrolledByAdmin && (
                  <span className="muted" style={{ marginLeft: "0.5rem", fontSize: "0.75rem" }}>
                    (admin-enrolled)
                  </span>
                )}
              </span>
              {(isAdmin || e.membershipId === currentMembershipId) && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={pendingId === e.membershipId}
                  aria-busy={pendingId === e.membershipId}
                  onClick={() => unenroll(e.membershipId)}
                >
                  {pendingId === e.membershipId
                    ? e.membershipId === currentMembershipId
                      ? "Unenrolling…"
                      : "Removing…"
                    : e.membershipId === currentMembershipId
                      ? "Unenroll"
                      : "Remove"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {!iAmEnrolled && currentMembershipId !== null && (
        <button
          type="button"
          disabled={pendingId === "self"}
          aria-busy={pendingId === "self"}
          onClick={() => enroll()}
        >
          {pendingId === "self" ? "Enrolling…" : "Enroll me"}
        </button>
      )}

      {isAdmin && notEnrolled.length > 0 && (
        <div className="field">
          <label>Admin-enroll an active member</label>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {notEnrolled.map((m) => (
              <div key={m.membershipId} className="header-row">
                <span>{m.name}</span>
                <button
                  type="button"
                  className="button-secondary"
                  disabled={pendingId === m.membershipId}
                  aria-busy={pendingId === m.membershipId}
                  onClick={() => enroll(m.membershipId)}
                >
                  {pendingId === m.membershipId ? "Enrolling…" : "Enroll"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {isAdmin && (
        <div
          className="card"
          style={{
            marginTop: "1rem",
            marginBottom: 0,
            borderColor: rosterReady ? "rgba(126, 147, 255, 0.65)" : undefined,
          }}
        >
          <strong>
            {rosterReady
              ? "Next step: review pairings and finalize"
              : `Next step: enroll at least ${minimumEnrollmentCount} members`}
          </strong>
          <p className="muted" style={{ lineHeight: 1.5 }}>
            {allActiveMembersEnrolled
              ? "All active club members are enrolled."
              : "You can stop enrolling when the tournament roster is ready."}{" "}
            {rosterReady
              ? "Review the proposed entrants below, adjust them if needed, then finalize the tournament."
              : `You currently have ${enrolled.length}; the pairing preview will appear once ${minimumEnrollmentCount} members are enrolled.`}
          </p>
          {rosterReady && (
            <a
              className="button"
              href="#finalize-tournament"
              onClick={focusFinalizeSection}
            >
              Review pairings ↓
            </a>
          )}
        </div>
      )}

      {error && <p className="error-text">{error}</p>}
    </div>
  );
}
