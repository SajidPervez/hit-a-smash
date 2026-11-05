"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fireWinConfetti } from "@/lib/confetti";
import { useHoldOverride } from "./HeldScoreGate";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
type Game = { gameNumber: number; scoreA: number; scoreB: number };

function GameCorrectionForm({
  matchId,
  gameNumber,
  entrantAName,
  entrantBName,
  initialScoreA,
  initialScoreB,
  onSaved,
}: {
  matchId: string;
  gameNumber: number;
  entrantAName: string;
  entrantBName: string;
  initialScoreA: number;
  initialScoreB: number;
  onSaved?: () => void;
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

    onSaved?.();
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`gameScoreA-${matchId}-${gameNumber}`}
          aria-label={entrantAName}
          type="number"
          min={0}
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
          required
          className="w-20 font-mono"
        />
        <Input
          id={`gameScoreB-${matchId}-${gameNumber}`}
          aria-label={entrantBName}
          type="number"
          min={0}
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
          required
          className="w-20 font-mono"
        />
        <Button type="submit" size="sm" disabled={submitting} aria-busy={submitting}>
          {submitting ? "Saving…" : "Save correction"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}

function RecordGameForm({
  matchId,
  gameNumber,
  entrantAName,
  entrantBName,
  userSide,
  onSaved,
}: {
  matchId: string;
  gameNumber: number;
  entrantAName: string;
  entrantBName: string;
  userSide?: "A" | "B" | null;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [scoreA, setScoreA] = useState("");
  const [scoreB, setScoreB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const overrideHold = useHoldOverride();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/games`, {
      method: "POST",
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

    const body = await response.json();
    const decidedMatch = body?.match;
    const winnerSide =
      decidedMatch?.winnerId === decidedMatch?.entrantAId
        ? "A"
        : decidedMatch?.winnerId === decidedMatch?.entrantBId
          ? "B"
          : null;
    if (winnerSide && userSide && winnerSide === userSide) {
      fireWinConfetti();
    }

    setScoreA("");
    setScoreB("");
    setOpen(false);
    onSaved?.();
    router.refresh();
  }

  if (!open) {
    return (
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Record game {gameNumber} score
      </Button>
    );
  }
  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <span className="text-xs text-muted-foreground">Game {gameNumber}</span>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`gameScoreA-${matchId}-new`}
          aria-label={entrantAName}
          type="number"
          min={0}
          placeholder="Score A"
          value={scoreA}
          onChange={(e) => setScoreA(e.target.value)}
          required
          className="w-24 font-mono"
        />
        <Input
          id={`gameScoreB-${matchId}-new`}
          aria-label={entrantBName}
          type="number"
          min={0}
          placeholder="Score B"
          value={scoreB}
          onChange={(e) => setScoreB(e.target.value)}
          required
          className="w-24 font-mono"
        />
        <Button type="submit" size="sm" disabled={submitting} aria-busy={submitting}>
          {submitting ? "Saving…" : "Save result"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => setOpen(false)}
      >
        Cancel
      </Button>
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
  bestOf3 = false,
  userSide,
}: {
  matchId: string;
  entrantAName: string;
  entrantBName: string;
  games: Game[];
  winnerId: string | null;
  canRecord: boolean;
  canCorrect: boolean;
  bestOf3?: boolean;
  userSide?: "A" | "B" | null;
}) {
  const maxGames = bestOf3 ? 3 : 1;
  const [editingGame, setEditingGame] = useState<number | null>(null);

  return (
    <div className="flex flex-col gap-2">
      {canRecord && !winnerId && games.length < maxGames && (
        <p className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
          {bestOf3
            ? "Best of 3 — first to win 2 games takes the match"
            : "Single game — this game decides the match"}
        </p>
      )}
      {games.map((g) => (
        <div key={g.gameNumber} className="flex flex-col gap-1">
          <p className="w-fit rounded-md border border-border bg-black/5 px-2.5 dark:bg-black/25 py-1 font-mono text-xs font-semibold tabular-nums text-foreground/80">
            Game {g.gameNumber} — {g.scoreA}:{g.scoreB}
          </p>
          {canCorrect && (
            <Collapsible
              open={editingGame === g.gameNumber}
              onOpenChange={(open) => setEditingGame(open ? g.gameNumber : null)}
            >
              <CollapsibleTrigger className="self-start font-mono text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                {editingGame === g.gameNumber ? "Close" : "Edit"}
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-2">
                <GameCorrectionForm
                  matchId={matchId}
                  gameNumber={g.gameNumber}
                  entrantAName={entrantAName}
                  entrantBName={entrantBName}
                  initialScoreA={g.scoreA}
                  initialScoreB={g.scoreB}
                  onSaved={() => setEditingGame(null)}
                />
              </CollapsibleContent>
            </Collapsible>
          )}
        </div>
      ))}
      {canRecord && !winnerId && games.length < maxGames && (
        <RecordGameForm
          matchId={matchId}
          gameNumber={games.length + 1}
          entrantAName={entrantAName}
          entrantBName={entrantBName}
          userSide={userSide}
        />
      )}
    </div>
  );
}
