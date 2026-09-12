"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
      <button
        type="button"
        className="button-secondary"
        onClick={() => setConfirming(true)}
      >
        Pause tournament
      </button>
    );
  }

  return (
    <span>
      <span className="muted">Pause scoring? </span>
      <button
        type="button"
        className="button-secondary"
        onClick={handleConfirm}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Pausing…" : "Confirm pause"}
      </button>
      <button
        type="button"
        className="button-secondary"
        onClick={() => setConfirming(false)}
        disabled={submitting}
      >
        Never mind
      </button>
      {error && <p className="error-text">{error}</p>}
    </span>
  );
}
