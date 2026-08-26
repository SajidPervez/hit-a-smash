"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ForfeitButton({
  matchId,
  entrantAId,
  entrantAName,
  entrantBId,
  entrantBName,
}: {
  matchId: string;
  entrantAId: string;
  entrantAName: string;
  entrantBId: string;
  entrantBName: string;
}) {
  const router = useRouter();
  const [forfeitingEntrantId, setForfeitingEntrantId] = useState(entrantAId);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/forfeit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ forfeitingEntrantId }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not record forfeit",
      );
      return;
    }

    router.refresh();
  }

  if (!confirming) {
    return (
      <div className="score-entry-row">
        <select
          aria-label="Forfeiting entrant"
          value={forfeitingEntrantId}
          onChange={(e) => setForfeitingEntrantId(e.target.value)}
        >
          <option value={entrantAId}>{entrantAName}</option>
          <option value={entrantBId}>{entrantBName}</option>
        </select>
        <button
          type="button"
          className="button-secondary"
          onClick={() => setConfirming(true)}
          style={{ whiteSpace: "nowrap" }}
        >
          Forfeit
        </button>
      </div>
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
        {submitting ? "Forfeiting…" : "Confirm forfeit"}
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
