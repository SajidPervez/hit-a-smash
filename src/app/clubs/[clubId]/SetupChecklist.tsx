"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon, ChevronRightIcon } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import CopyButton from "@/components/CopyButton";
import { cn } from "@/lib/utils";

/**
 * Admin-only setup checklist for a club dashboard (see CONTEXT.md). Items are
 * computed server-side from real state — recruiting completes when the club
 * reaches the 4-active-member tournament floor, the tournament item completes
 * once the club has any tournament. Dismissal is persisted per membership.
 */

const ACTIVE_MEMBER_FLOOR = 4;

export default function SetupChecklist({
  clubId,
  membershipId,
  clubName,
  inviteCode,
  activeMemberCount,
  hasAnyTournament,
}: {
  clubId: string;
  membershipId: string;
  clubName: string;
  inviteCode: string;
  activeMemberCount: number;
  hasAnyTournament: boolean;
}) {
  const [dismissed, setDismissed] = useState(false);
  const [showInviteCode, setShowInviteCode] = useState(false);

  if (dismissed) return null;

  async function handleDismiss() {
    // Hide optimistically; the persisted flag means the server agrees on the
    // next render. If the POST fails the checklist stays hidden until then.
    setDismissed(true);
    try {
      await fetch(`/api/memberships/${membershipId}/checklist-dismiss`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
    } catch {
      // Best-effort — the checklist is guidance, not data.
    }
  }

  // The skill item is effectively always done here: the dashboard redirects
  // PENDING members to onboarding before this card can render.
  const skillDone = true;
  const recruitDone = activeMemberCount >= ACTIVE_MEMBER_FLOOR;
  const tournamentDone = hasAnyTournament;
  const doneCount = [skillDone, recruitDone, tournamentDone].filter(Boolean)
    .length;

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
        <div>
          <span className="eyebrow text-primary">
            GET STARTED
            {doneCount === 3 ? " · ALL SET" : ` · ${doneCount} OF 3`}
          </span>
          <CardTitle as="h2" className="text-lg">
            Set up {clubName}
          </CardTitle>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleDismiss}
          aria-label="Dismiss setup checklist"
        >
          Dismiss
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col">
        <ChecklistItem done={skillDone} step={1}>
          <ItemText title="Set your skill level" done={skillDone}>
            Done — you&apos;re an active member and count toward tournaments.
          </ItemText>
        </ChecklistItem>

        <ChecklistItem done={recruitDone} step={2}>
          <ItemText
            title={
              recruitDone
                ? "Grow the club to 4 active members"
                : `Recruit players — ${activeMemberCount} of ${ACTIVE_MEMBER_FLOOR} active`
            }
            done={recruitDone}
          >
            {recruitDone
              ? "Done — the club can open tournaments."
              : "Share the invite code; every joiner picks a skill level."}
          </ItemText>
          {!recruitDone && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowInviteCode((v) => !v)}
                aria-expanded={showInviteCode}
              >
                {showInviteCode ? "Hide invite code" : "Show invite code"}
              </Button>
              {showInviteCode && (
                <>
                  <code className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-sm font-bold tracking-[0.15em] text-primary">
                    {inviteCode}
                  </code>
                  <CopyButton value={inviteCode} label="Code" />
                </>
              )}
            </div>
          )}
        </ChecklistItem>

        <ChecklistItem done={tournamentDone} step={3}>
          <ItemText title="Create your first tournament" done={tournamentDone}>
            {tournamentDone
              ? "Done — find it in the tournaments list below."
              : "Singles, doubles, or teams — entrants are seeded by skill."}
          </ItemText>
          {!tournamentDone && (
            <Link
              href={`/clubs/${clubId}/tournaments/new`}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "mt-2 w-fit",
              )}
            >
              Create a tournament
              <ChevronRightIcon className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </ChecklistItem>
      </CardContent>
    </Card>
  );
}

function ChecklistItem({
  done,
  step,
  children,
}: {
  done: boolean;
  step: number;
  children: React.ReactNode;
}) {
  return (
    <div
      data-done={done}
      className="flex items-start gap-3 border-b border-border py-3 first:pt-0 last:border-b-0 last:pb-0"
    >
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border font-mono text-[0.6875rem] font-bold",
          done
            ? "border-success bg-success/15 text-success"
            : "border-border text-muted-foreground",
        )}
      >
        {done ? <CheckIcon className="size-3.5" /> : step}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

function ItemText({
  title,
  done,
  children,
}: {
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <p
        className={cn(
          "text-sm font-medium",
          done ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {title}
      </p>
      <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">
        {children}
      </p>
    </>
  );
}
