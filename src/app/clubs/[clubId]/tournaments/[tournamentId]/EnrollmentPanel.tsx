"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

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
      setError(
        typeof body.error === "string" ? body.error : "Could not enroll",
      );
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
    <Card>
      <CardHeader>
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          §01 · Enrollment
        </span>
        <CardTitle>Roster</CardTitle>
        <CardDescription>{enrolled.length} enrolled</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {enrolled.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one enrolled yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {enrolled.map((e) => (
              <div
                key={e.membershipId}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>
                  {e.name}
                  {e.enrolledByAdmin && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      (admin-enrolled)
                    </span>
                  )}
                </span>
                {(isAdmin || e.membershipId === currentMembershipId) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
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
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}

        {!iAmEnrolled && currentMembershipId !== null && (
          <Button
            type="button"
            className="self-start"
            disabled={pendingId === "self"}
            aria-busy={pendingId === "self"}
            onClick={() => enroll()}
          >
            {pendingId === "self" ? "Enrolling…" : "Enroll me"}
          </Button>
        )}

        {isAdmin && notEnrolled.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Admin-enroll an active member
            </span>
            <div className="flex flex-col gap-2">
              {notEnrolled.map((m) => (
                <div
                  key={m.membershipId}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <span>{m.name}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={pendingId === m.membershipId}
                    aria-busy={pendingId === m.membershipId}
                    onClick={() => enroll(m.membershipId)}
                  >
                    {pendingId === m.membershipId ? "Enrolling…" : "Enroll"}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {isAdmin && (
          <Card
            size="sm"
            className={cn(rosterReady && "ring-1 ring-ring")}
          >
            <CardContent className="flex flex-col gap-2">
              <strong className="text-sm font-medium">
                {rosterReady
                  ? "Next step: review pairings, then lock the roster"
                  : `Next step: enroll at least ${minimumEnrollmentCount} members`}
              </strong>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {allActiveMembersEnrolled
                  ? "All active club members are enrolled."
                  : "You can stop enrolling when the tournament roster is ready."}{" "}
                {rosterReady
                  ? "Review the proposed entrants below, adjust them if needed, then generate the schedule & bracket — that locks the roster, so no more enrolling after that."
                  : `You currently have ${enrolled.length}; the pairing preview will appear once ${minimumEnrollmentCount} members are enrolled.`}
              </p>
              {rosterReady && (
                <a
                  className={cn(buttonVariants({ variant: "default" }), "self-start")}
                  href="#finalize-tournament"
                  onClick={focusFinalizeSection}
                >
                  Review pairings ↓
                </a>
              )}
            </CardContent>
          </Card>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
