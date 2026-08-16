"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ScoreEntryForm({
  matchId,
  entrantAName,
  entrantBName,
  mode = "record",
  initialScoreA,
  initialScoreB,
}: {
  matchId: string;
  entrantAName: string;
  entrantBName: string;
  mode?: "record" | "correct";
  initialScoreA?: number;
  initialScoreB?: number;
}) {
  const router = useRouter();
  const [scoreA, setScoreA] = useState(initialScoreA?.toString() ?? "");
  const [scoreB, setScoreB] = useState(initialScoreB?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/result`, {
      method: mode === "correct" ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scoreA: Number(scoreA), scoreB: Number(scoreB) }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not save result",
      );
      return;
    }

    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{ display: "flex", gap: "0.5rem", alignItems: "flex-end" }}
    >
      <div className="field">
        <label htmlFor={`scoreA-${matchId}-${mode}`}>{entrantAName}</label>
        <input
          id={`scoreA-${matchId}-${mode}`}
          type="number"
          min={0}
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
          required
          style={{ width: "4rem" }}
        />
      </div>
      <div className="field">
        <label htmlFor={`scoreB-${matchId}-${mode}`}>{entrantBName}</label>
        <input
          id={`scoreB-${matchId}-${mode}`}
          type="number"
          min={0}
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
          required
          style={{ width: "4rem" }}
        />
      </div>
      <button type="submit" disabled={submitting}>
        {mode === "correct" ? "Save correction" : "Save result"}
      </button>
      {error && <p className="error-text">{error}</p>}
    </form>
  );
}
