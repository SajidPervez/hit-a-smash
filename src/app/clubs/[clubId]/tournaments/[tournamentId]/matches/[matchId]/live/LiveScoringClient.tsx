"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import EntrantBadge from "@/components/EntrantBadge";
import { entrantTextColor, type EntrantBadge as EntrantBadgeType } from "@/lib/entrantColors";
import { fireWinConfetti } from "@/lib/confetti";
import { cn } from "@/lib/utils";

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

function ScoreboardSide({
  name,
  score,
  badge,
  leading,
  dimmed,
}: {
  name: string;
  score: number;
  badge?: EntrantBadgeType;
  leading: boolean;
  dimmed: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2">
      <span
        className={cn(
          "flex max-w-full items-center justify-center gap-2 text-sm font-medium",
          dimmed ? "text-muted-foreground" : "text-foreground",
          leading && "text-foreground",
        )}
      >
        {badge && <EntrantBadge badge={badge} />}
        <span className="line-clamp-2 break-words" title={name}>
          {name}
        </span>
      </span>
      <span
        className={cn(
          "font-heading text-6xl font-extrabold leading-none tracking-tight tabular-nums sm:text-7xl",
          leading ? "" : "text-muted-foreground",
        )}
        style={leading && badge ? { color: entrantTextColor(badge.color) } : undefined}
      >
        {score}
      </span>
    </div>
  );
}

export default function LiveScoringClient({
  matchId,
  initial,
  entrantABadge,
  entrantBBadge,
  entrantALabel,
  entrantBLabel,
  entrantAButtonLabel,
  entrantBButtonLabel,
  userSide,
  entrantAWins,
}: {
  matchId: string;
  initial: LiveState;
  entrantABadge?: EntrantBadgeType;
  entrantBBadge?: EntrantBadgeType;
  entrantALabel?: string | null;
  entrantBLabel?: string | null;
  /** Short label for the +1 buttons (teams get "Team N · Color"). */
  entrantAButtonLabel?: string | null;
  entrantBButtonLabel?: string | null;
  /** Which side the current scorer is on — drives the win confetti. */
  userSide?: "A" | "B" | null;
  /** Meaningful once locked: whether entrant A is the winner. */
  entrantAWins: boolean;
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
      if (
        userSide &&
        ((entrantAWins && userSide === "A") || (!entrantAWins && userSide === "B"))
      ) {
        fireWinConfetti();
      }
      router.refresh();
    }
  }

  const leaderIsA = live.scoreA >= live.scoreB;

  return (
    <>
      <Card>
        <CardContent className="flex flex-col items-center gap-5 py-8">
          <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-4">
            <ScoreboardSide
              name={entrantALabel ?? live.entrantAName}
              score={live.scoreA}
              badge={entrantABadge}
              leading={leaderIsA}
              dimmed={live.locked && live.winnerName !== live.entrantAName}
            />
            <div className="flex flex-col items-center gap-1">
              <span className="font-mono text-[0.625rem] font-bold tracking-[0.2em] text-muted-foreground">
                VS
              </span>
              <div
                className={cn(
                  "h-px w-8",
                  live.locked ? "bg-transparent" : "bg-destructive/60",
                )}
              />
            </div>
            <ScoreboardSide
              name={entrantBLabel ?? live.entrantBName}
              score={live.scoreB}
              badge={entrantBBadge}
              leading={!leaderIsA}
              dimmed={live.locked && live.winnerName !== live.entrantBName}
            />
          </div>
          {live.locked && live.winnerName && (
            <Badge variant="default">WINNER: {live.winnerName.toUpperCase()}</Badge>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <span className="eyebrow">§02 · LIVE POINT LOG</span>
        </CardHeader>
        <CardContent>
          <ul className="max-h-64 space-y-1 overflow-y-auto font-mono text-[0.8125rem] text-muted-foreground">
            {live.points.length === 0 && <li>No points yet.</li>}
            {[...live.points]
              .sort((a, b) => b.sequence - a.sequence)
              .map((p) => (
                <li key={p.id} className="flex items-baseline gap-2">
                  <span className="w-12 shrink-0 font-semibold tabular-nums text-foreground/80">
                    {p.scoreA}-{p.scoreB}
                  </span>
                  <span>→ {p.scoringEntrantName} point</span>
                </li>
              ))}
          </ul>
        </CardContent>
      </Card>

      {!live.locked && live.hasOpponent && (
        <Card>
          <CardContent className="flex flex-col gap-3">
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <Button
                type="button"
                size="lg"
                className="h-12 min-w-0 font-heading text-base font-bold"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => awardPoint("A")}
              >
                <span className="min-w-0 truncate">
                  {submitting
                    ? "Scoring…"
                    : `+1 ${entrantAButtonLabel ?? live.entrantAName}`}
                </span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-12 min-w-0 font-heading text-base font-bold"
                disabled={submitting}
                aria-busy={submitting}
                onClick={() => awardPoint("B")}
              >
                <span className="min-w-0 truncate">
                  {submitting
                    ? "Scoring…"
                    : `+1 ${entrantBButtonLabel ?? live.entrantBName}`}
                </span>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
