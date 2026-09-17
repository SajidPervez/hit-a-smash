"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

export default function CancelTournamentButton({
  tournamentId,
  label = "Cancel tournament",
}: {
  tournamentId: string;
  label?: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isArchive = label.startsWith("Archive");

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/tournaments/${tournamentId}/cancel`, {
      method: "POST",
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string"
          ? body.error
          : isArchive
            ? "Could not archive tournament"
            : "Could not cancel tournament",
      );
      return;
    }

    router.refresh();
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => setConfirming(true)}
      >
        {label}
      </Button>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-sm text-muted-foreground">Are you sure? </span>
      <Button
        type="button"
        variant="destructive"
        onClick={handleConfirm}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting
          ? isArchive
            ? "Archiving…"
            : "Cancelling…"
          : isArchive
            ? "Confirm archive"
            : "Confirm cancel"}
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => setConfirming(false)}
        disabled={submitting}
        aria-busy={submitting}
      >
        Never mind
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </span>
  );
}
