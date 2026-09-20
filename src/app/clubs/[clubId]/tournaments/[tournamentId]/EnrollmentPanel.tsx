"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { membershipColor } from "@/lib/entrantColors";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import ColorChip from "@/components/ColorChip";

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
        <span className="eyebrow">§01 · ENROLLMENT</span>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle className="text-xl">Roster</CardTitle>
          <Badge variant={rosterReady ? "default" : "secondary"}>
            {enrolled.length}/{minimumEnrollmentCount} ENROLLED
          </Badge>
        </div>
        <CardDescription>
          {rosterReady
            ? "Roster is ready to finalize."
            : `Enroll at least ${minimumEnrollmentCount} members to unlock finalization.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {enrolled.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one enrolled yet.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {enrolled.map((e) => (
              <div
                key={e.membershipId}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-elevated px-3.5 py-2.5 text-sm"
              >
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <ColorChip color={membershipColor(e.membershipId)} />
                  <span className="truncate">{e.name}</span>
                  {e.enrolledByAdmin && (
                    <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-muted-foreground">
                      admin-enrolled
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
            size="lg"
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
            <span className="eyebrow">Admin-enroll an active member</span>
            <div className="flex flex-col gap-2">
              {notEnrolled.map((m) => (
                <div
                  key={m.membershipId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3.5 py-2.5 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                    <ColorChip color={membershipColor(m.membershipId)} />
                    <span className="truncate">{m.name}</span>
                  </span>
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
            className={cn(
              "rounded-lg",
              rosterReady && "border-primary/50 bg-primary/5 ring-primary/30",
            )}
          >
            <CardContent className="flex flex-col gap-2">
              <strong className="text-sm font-semibold text-foreground">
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
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "sm" }),
                    "self-start",
                  )}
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
