"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type LivePoint = {
  id: string;
  sequence: number;
  scoredBy: "A" | "B";
  scoreA: number;
  scoreB: number;
  scoringEntrantName: string;
  createdAt: string | Date;
};

type LiveState = {
  matchId: string;
  entrantAName: string;
  entrantBName: string;
  scoreA: number;
  scoreB: number;
  locked: boolean;
  winnerName: string | null;
  hasOpponent: boolean;
  points: LivePoint[];
};

const POLL_INTERVAL_MS = 3000;

export default function LiveScoringClient({
  matchId,
  initial,
}: {
  matchId: string;
  initial: LiveState;
}) {
  const router = useRouter();
  const [live, setLive] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (live.locked) return;
    const interval = setInterval(async () => {
      const response = await fetch(`/api/matches/${matchId}/live`);
      if (response.ok) {
        const body = await response.json();
        setLive(body.live);
      }
    }, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [matchId, live.locked]);

  async function awardPoint(side: "A" | "B") {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/live/points`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ side }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(typeof body.error === "string" ? body.error : "Could not award point");
      return;
    }

    const body = await response.json();
    setLive(body.live);
    if (body.live.locked) {
      router.refresh();
    }
  }

  return (
    <>
      <div className="card">
        <div className="live-score-table">
          <span className="live-score-name">{live.entrantAName}</span>
          <span className="live-score-value">{live.scoreA}</span>
          <span className="live-score-name trailing">{live.entrantBName}</span>
          <span className="live-score-value trailing">{live.scoreB}</span>
        </div>
        {live.locked && live.winnerName && (
          <p className="badge badge-accent" style={{ alignSelf: "flex-start" }}>
            WINNER: {live.winnerName.toUpperCase()}
          </p>
        )}
      </div>

      <div className="card">
        <span className="section-label">§02 · LIVE POINT LOG</span>
        <div className="point-log">
          {live.points.length === 0 && <span>No points yet.</span>}
          {[...live.points]
            .sort((a, b) => b.sequence - a.sequence)
            .map((p) => (
              <span key={p.id}>
                {p.scoreA}-{p.scoreB} → {p.scoringEntrantName} point
              </span>
            ))}
        </div>
      </div>

      {!live.locked && live.hasOpponent && (
        <div className="card">
          {error && <p className="error-text">{error}</p>}
          <div className="action-row">
            <button
              type="button"
              disabled={submitting}
              aria-busy={submitting}
              onClick={() => awardPoint("A")}
            >
              {submitting ? "Scoring…" : `+1 ${live.entrantAName}`}
            </button>
            <button
              type="button"
              className="button-outline"
              disabled={submitting}
              aria-busy={submitting}
              onClick={() => awardPoint("B")}
            >
              {submitting ? "Scoring…" : `+1 ${live.entrantBName}`}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
