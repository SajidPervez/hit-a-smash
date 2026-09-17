"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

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
      <Card>
        <CardContent className="flex flex-col items-center gap-4 py-6">
          <div className="grid w-full grid-cols-2 gap-4 text-center">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">
                {live.entrantAName}
              </span>
              <span className="text-5xl font-bold tabular-nums">{live.scoreA}</span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm font-medium text-muted-foreground">
                {live.entrantBName}
              </span>
              <span className="text-5xl font-bold tabular-nums">{live.scoreB}</span>
            </div>
          </div>
          {live.locked && live.winnerName && (
            <Badge
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
            >
              Winner: {live.winnerName}
            </Badge>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            §02 · Live point log
          </span>
        </CardHeader>
        <CardContent>
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm text-muted-foreground">
            {live.points.length === 0 && <li>No points yet.</li>}
            {[...live.points]
              .sort((a, b) => b.sequence - a.sequence)
              .map((p) => (
                <li key={p.id}>
                  {p.scoreA}-{p.scoreB} → {p.scoringEntrantName} point
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>

      {!live.locked && live.hasOpponent && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                size="lg"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => awardPoint("A")}
              >
                {submitting ? "Scoring…" : `+1 ${live.entrantAName}`}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => awardPoint("B")}
              >
                {submitting ? "Scoring…" : `+1 ${live.entrantBName}`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
