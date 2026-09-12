"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
      <button
        type="button"
        className="button-secondary"
        onClick={() => setConfirming(true)}
      >
        {label}
      </button>
    );
  }

  return (
    <span>
      <span className="muted">Are you sure? </span>
      <button
        type="button"
        className="button-secondary"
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
      </button>
      <button
        type="button"
        className="button-secondary"
        onClick={() => setConfirming(false)}
        disabled={submitting}
        aria-busy={submitting}
      >
        Never mind
      </button>
      {error && <p className="error-text">{error}</p>}
    </span>
  );
}
