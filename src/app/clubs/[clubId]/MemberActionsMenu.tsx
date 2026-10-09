"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontalIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * The ⋯ menu on a member row: admin-only membership actions. Promotion is
 * one-way in this version, so it runs immediately under its explicit
 * "Make admin" label; removal opens a confirmation naming the player and
 * explaining what actually happens to their membership and records.
 */
export default function MemberActionsMenu({
  clubId,
  clubName,
  membershipId,
  memberName,
  canPromote,
  canRemove,
}: {
  clubId: string;
  clubName: string;
  membershipId: string;
  memberName: string;
  canPromote: boolean;
  canRemove: boolean;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canPromote && !canRemove) return null;

  async function makeAdmin() {
    setError(null);
    setSubmitting(true);
    const response = await fetch(
      `/api/clubs/${clubId}/memberships/${membershipId}/promote`,
      { method: "POST" },
    );
    setSubmitting(false);
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not make this member an admin",
      );
      return;
    }
    router.refresh();
  }

  async function removeFromClub() {
    setError(null);
    setSubmitting(true);
    const response = await fetch(
      `/api/clubs/${clubId}/memberships/${membershipId}`,
      { method: "DELETE" },
    );
    setSubmitting(false);
    if (!response.ok) {
      // Keep the confirmation open with the error visible so the member
      // row stays intact and the action can be retried.
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not remove this member",
      );
      return;
    }
    setConfirmOpen(false);
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={`More actions for ${memberName}`}
            >
              <MoreHorizontalIcon className="size-4" aria-hidden="true" />
            </Button>
          }
        />
        <DropdownMenuContent align="end">
          {canPromote && (
            <DropdownMenuItem
              disabled={submitting}
              onClick={() => {
                void makeAdmin();
              }}
            >
              Make admin
            </DropdownMenuItem>
          )}
          {canRemove && (
            <DropdownMenuItem
              variant="destructive"
              disabled={submitting}
              onClick={() => setConfirmOpen(true)}
            >
              Remove from club
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {canRemove && (
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent size="sm">
            <AlertDialogHeader>
              <AlertDialogTitle>
                Remove {memberName} from {clubName}?
              </AlertDialogTitle>
              <AlertDialogDescription>
                {memberName} immediately loses active membership and leaves the
                club roster. Their existing match results and tournament
                records are kept for history. This can&apos;t be undone from
                here.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => {
                  void removeFromClub();
                }}
              >
                {submitting ? "Removing…" : "Remove from club"}
              </AlertDialogAction>
            </AlertDialogFooter>
            {error && (
              <p className="-mt-2 text-sm text-destructive" role="alert">
                {error}
              </p>
            )}
          </AlertDialogContent>
        </AlertDialog>
      )}

      {!confirmOpen && error && (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </>
  );
}