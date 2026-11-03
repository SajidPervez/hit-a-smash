"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

/**
 * Admin control to switch the knockout stage (final included) between best of
 * 3 and a single game while the tournament is running. The page only renders
 * it until a knockout game has been scored; the server enforces the same rule
 * and checks that the caller is a club admin.
 */
export default function KnockoutFormatEditor({
  tournamentId,
  bestOf3,
}: {
  tournamentId: string;
  bestOf3: boolean;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/knockout-format`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ knockoutBestOf3: !bestOf3 }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const message =
          body && typeof body === "object" && "error" in body
            ? (body as { error: unknown }).error
            : null;
        setError(
          typeof message === "string" ? message : "Could not change the knockout format",
        );
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-1 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={saving}
          aria-busy={saving}
          onClick={() => void toggle()}
        >
          {saving
            ? "Saving…"
            : bestOf3
              ? "Make knockout a single game"
              : "Make knockout best of 3"}
        </Button>
        <span className="text-xs text-muted-foreground">
          Can be changed until the first knockout game is scored.
        </span>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
