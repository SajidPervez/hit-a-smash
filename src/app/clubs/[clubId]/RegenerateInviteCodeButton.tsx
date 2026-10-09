"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

/**
 * Gives the club a fresh invite code. Regenerating immediately invalidates
 * the previous code for new joins; members who already joined with it are
 * unaffected — the confirmation says exactly that before anything happens.
 */
export default function RegenerateInviteCodeButton({
  clubId,
}: {
  clubId: string;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRegenerate() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/clubs/${clubId}/invite-code`, {
      method: "POST",
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not regenerate the invite code",
      );
      return;
    }

    router.refresh();
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={
          <Button type="button" variant="outline" size="sm">
            Regenerate invite code
          </Button>
        }
      />
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>Regenerate the invite code?</AlertDialogTitle>
          <AlertDialogDescription>
            The current code stops working for new joins right away, and the
            club gets a new code to share. Members who already joined with the
            old code are unaffected.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={submitting}
            aria-busy={submitting}
            onClick={() => {
              void handleRegenerate();
            }}
          >
            {submitting ? "Regenerating…" : "Regenerate"}
          </AlertDialogAction>
        </AlertDialogFooter>
        {error && (
          <p className="-mt-2 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}