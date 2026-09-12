"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Game = { gameNumber: number; scoreA: number; scoreB: number };

function GameCorrectionForm({
  matchId,
  gameNumber,
  entrantAName,
  entrantBName,
  initialScoreA,
  initialScoreB,
}: {
  matchId: string;
  gameNumber: number;
  entrantAName: string;
  entrantBName: string;
  initialScoreA: number;
  initialScoreB: number;
}) {
  const router = useRouter();
  const [scoreA, setScoreA] = useState(initialScoreA.toString());
  const [scoreB, setScoreB] = useState(initialScoreB.toString());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(
      `/api/matches/${matchId}/games/${gameNumber}`,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scoreA: Number(scoreA), scoreB: Number(scoreB) }),
      },
    );

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not save correction",
      );
      return;
    }

    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <div className="score-entry-row">
        <input
          id={`gameScoreA-${matchId}-${gameNumber}`}
          aria-label={entrantAName}
          type="number"
          min={0}
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
          required
          className="mono"
        />
        <input
          id={`gameScoreB-${matchId}-${gameNumber}`}
          aria-label={entrantBName}
          type="number"
          min={0}
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
          required
          className="mono"
        />
        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          style={{ whiteSpace: "nowrap" }}
        >
          {submitting ? "Saving…" : "Save correction"}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
    </form>
  );
}

function RecordGameForm({
  matchId,
  gameNumber,
  entrantAName,
  entrantBName,
}: {
  matchId: string;
  gameNumber: number;
  entrantAName: string;
  entrantBName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scoreA, setScoreA] = useState("");
  const [scoreB, setScoreB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/games`, {
      method: "POST",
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

  if (!open) {
    return (
      <button
        type="button"
        className="button button-secondary score-entry-trigger"
        onClick={() => setOpen(true)}
      >
        Record game {gameNumber}
      </button>
    );
  }
  return (
    <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <span className="muted" style={{ fontSize: "0.75rem" }}>Game {gameNumber}</span>
      <div className="score-entry-row">
        <input
          id={`gameScoreA-${matchId}-new`}
          aria-label={entrantAName}
          type="number"
          min={0}
          placeholder="Score A"
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
          required
          className="mono"
        />
        <input
          id={`gameScoreB-${matchId}-new`}
          aria-label={entrantBName}
          type="number"
          min={0}
          placeholder="Score B"
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
          required
          className="mono"
        />
        <button
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
          style={{ whiteSpace: "nowrap" }}
        >
          {submitting ? "Saving…" : "Save result"}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      <button
        type="button"
        className="button button-secondary"
        onClick={() => setOpen(false)}
      >
        Cancel
      </button>
    </form>
  );
}

export default function MatchGamesPanel({
  matchId,
  entrantAName,
  entrantBName,
  games,
  winnerId,
  canRecord,
  canCorrect,
}: {
  matchId: string;
  entrantAName: string;
  entrantBName: string;
  games: Game[];
  winnerId: string | null;
  canRecord: boolean;
  canCorrect: boolean;
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      {games.map((g) => (
        <div key={g.gameNumber}>
          <div className="match-line secondary">
            <span>Game {g.gameNumber} — {g.scoreA}:{g.scoreB}</span>
          </div>
          {canCorrect && (
            <details>
              <summary className="muted">Edit</summary>
              <GameCorrectionForm
                matchId={matchId}
                gameNumber={g.gameNumber}
                entrantAName={entrantAName}
                entrantBName={entrantBName}
                initialScoreA={g.scoreA}
                initialScoreB={g.scoreB}
              />
            </details>
          )}
        </div>
      ))}
      {canRecord && !winnerId && games.length < 3 && (
        <RecordGameForm
          matchId={matchId}
          gameNumber={games.length + 1}
          entrantAName={entrantAName}
          entrantBName={entrantBName}
        />
      )}
    </div>
  );
}
