"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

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
          className="border-input bg-transparent h-9 flex-1 min-w-0 rounded-md border px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
        >
          <option value={entrantAId}>{entrantAName}</option>
          <option value={entrantBId}>{entrantBName}</option>
        </select>
        <Button
          type="button"
          variant="outline"
          onClick={() => setConfirming(true)}
          className="whitespace-nowrap"
        >
          Forfeit
        </Button>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span className="muted">Are you sure? </span>
      <Button
        type="button"
        variant="destructive"
        onClick={handleConfirm}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Forfeiting…" : "Confirm forfeit"}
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
      {error && <p className="error-text">{error}</p>}
    </span>
  );
}
