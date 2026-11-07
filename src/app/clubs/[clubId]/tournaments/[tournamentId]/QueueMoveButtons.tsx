"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type Move = "up" | "down" | "next";

/**
 * Admin controls for one match in a court's queue: a place earlier, a place
 * later, or straight to next (behind the match on court now). The server does
 * the move and refuses one that would double-book a player; its reason is shown
 * here. The page re-renders afterwards, so the queue shows the new order.
 */
export default function QueueMoveButtons({
  matchId,
  canMoveUp,
  canMoveDown,
  canPlayNext,
}: {
  matchId: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  /** Further back than next, so jumping to next actually changes something. */
  canPlayNext: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function move(direction: Move) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/matches/${matchId}/queue`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ move: direction }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const message =
          body && typeof body === "object" && "error" in body
            ? (body as { error: unknown }).error
            : null;
        setError(typeof message === "string" ? message : "Could not move the match");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1 flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="Move earlier"
          title="Move earlier"
          disabled={busy || !canMoveUp}
          onClick={() => void move("up")}
          className="min-h-9 min-w-9"
        >
          <ChevronUpIcon aria-hidden="true" />
        </Button>
        <Button
          type="button"
          size="icon-sm"
          variant="outline"
          aria-label="Move later"
          title="Move later"
          disabled={busy || !canMoveDown}
          onClick={() => void move("down")}
          className="min-h-9 min-w-9"
        >
          <ChevronDownIcon aria-hidden="true" />
        </Button>
        {canPlayNext && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void move("next")}
            className="min-h-9"
          >
            Play next
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
