"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fireWinConfetti } from "@/lib/confetti";
import { useHoldOverride } from "./HeldScoreGate";

export default function ScoreEntryForm({
  matchId,
  entrantAName,
  entrantBName,
  mode = "record",
  initialScoreA,
  initialScoreB,
  userSide,
}: {
  matchId: string;
  entrantAName: string;
  entrantBName: string;
  mode?: "record" | "correct";
  initialScoreA?: number;
  initialScoreB?: number;
  /** Which side the current user is on — drives the win confetti. */
  userSide?: "A" | "B" | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(mode === "correct");
  const [scoreA, setScoreA] = useState(initialScoreA?.toString() ?? "");
  const [scoreB, setScoreB] = useState(initialScoreB?.toString() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const overrideHold = useHoldOverride();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/result`, {
      method: mode === "correct" ? "PATCH" : "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scoreA: Number(scoreA),
        scoreB: Number(scoreB),
        ...(overrideHold ? { overrideHold: true } : {}),
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not save result",
      );
      return;
    }

    if (mode === "record" && userSide) {
      const body = await response.json();
      const decidedMatch = body?.match;
      const winnerSide =
        decidedMatch?.winnerId === decidedMatch?.entrantAId
          ? "A"
          : decidedMatch?.winnerId === decidedMatch?.entrantBId
            ? "B"
            : null;
      if (winnerSide && winnerSide === userSide) {
        fireWinConfetti();
      }
    }

    router.refresh();
  }
  if (mode === "record" && !open) {
    return (
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
      >
        Record score
      </Button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`scoreA-${matchId}-${mode}`}
          aria-label={entrantAName}
          type="number"
          min={0}
          placeholder="Score A"
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
          required
          className="h-10 w-24 text-center font-mono text-base font-bold"
        />
        <Input
          id={`scoreB-${matchId}-${mode}`}
          aria-label={entrantBName}
          type="number"
          min={0}
          placeholder="Score B"
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
          required
          className="h-10 w-24 text-center font-mono text-base font-bold"
        />
        <Button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          className="whitespace-nowrap"
        >
          {submitting
            ? "Saving…"
            : mode === "correct"
              ? "Save correction"
              : "Save result"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {mode === "record" && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => setOpen(false)}
        >
          Cancel
        </Button>
      )}
    </form>
  );
}
