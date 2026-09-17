"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

export default function PauseTournamentButton({
  tournamentId,
}: {
  tournamentId: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);
    const response = await fetch(`/api/tournaments/${tournamentId}/pause`, {
      method: "POST",
    });
    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not pause tournament",
      );
      return;
    }

    router.refresh();
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="secondary"
        onClick={() => setConfirming(true)}
      >
        Pause tournament
      </Button>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-sm text-muted-foreground">Pause scoring? </span>
      <Button
        type="button"
        variant="secondary"
        onClick={handleConfirm}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Pausing…" : "Confirm pause"}
      </Button>
      <Button
        type="button"
        variant="secondary"
        onClick={() => setConfirming(false)}
        disabled={submitting}
      >
        Never mind
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </span>
  );
}
