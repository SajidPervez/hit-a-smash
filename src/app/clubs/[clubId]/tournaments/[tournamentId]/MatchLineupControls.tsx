"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Person = { id: string; name: string };

export type LineupSide = {
  entrantId: string;
  label: string;
  members: Person[];
  /** Who is currently fielded for this side. */
  playingIds: string[];
  isTrio: boolean;
  /** Set when the reserve has been substituted in for this player. */
  substitutedOutId: string | null;
};

async function errorMessage(response: Response, fallback: string) {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    // Empty or non-JSON error body.
  }
  return fallback;
}

/**
 * Admin controls for one undecided match: change which two members of a
 * rotating trio play, and substitute the tournament's reserve for a player.
 */
export default function MatchLineupControls({
  matchId,
  sides,
  reserve,
}: {
  matchId: string;
  sides: LineupSide[];
  reserve: Person | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(request: () => Promise<Response>, fallback: string) {
    setError(null);
    setBusy(true);
    try {
      const response = await request();
      if (!response.ok) {
        setError(await errorMessage(response, fallback));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const json = { "content-type": "application/json" };

  return (
    <div className="mt-2.5 flex flex-col gap-2 rounded-lg border border-dashed border-border p-2.5 text-sm">
      {sides.map((side) => {
        const nameOf = (id: string) =>
          side.members.find((m) => m.id === id)?.name ??
          (reserve?.id === id ? reserve.name : "Unknown");
        const benched = side.members.filter((m) => !side.playingIds.includes(m.id));
        return (
          <div key={side.entrantId} className="flex flex-col gap-1.5">
            <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
              {side.label} · playing {side.playingIds.map(nameOf).join(" & ")}
              {benched.length > 0 && ` · bench ${benched.map((m) => m.name).join(", ")}`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {side.isTrio && (
                <Select
                  value=""
                  onValueChange={(sitting) =>
                    call(
                      () =>
                        fetch(`/api/matches/${matchId}/lineup`, {
                          method: "PUT",
                          headers: json,
                          body: JSON.stringify({
                            entrantId: side.entrantId,
                            membershipIds: side.members
                              .map((m) => m.id)
                              .filter((id) => id !== sitting),
                          }),
                        }),
                      "Could not change the lineup",
                    )
                  }
                >
                  <SelectTrigger size="sm" aria-label={`Sit out for ${side.label}`} disabled={busy}>
                    <SelectValue placeholder="Sit out…" />
                  </SelectTrigger>
                  <SelectContent>
                    {side.members.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.name} sits out
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {reserve && !side.substitutedOutId && (
                <Select
                  value=""
                  onValueChange={(outId) =>
                    call(
                      () =>
                        fetch(`/api/matches/${matchId}/substitution`, {
                          method: "POST",
                          headers: json,
                          body: JSON.stringify({
                            entrantId: side.entrantId,
                            outMembershipId: outId,
                          }),
                        }),
                      "Could not substitute the reserve",
                    )
                  }
                >
                  <SelectTrigger
                    size="sm"
                    aria-label={`Substitute reserve for ${side.label}`}
                    disabled={busy}
                  >
                    <SelectValue placeholder={`Sub in ${reserve.name}…`} />
                  </SelectTrigger>
                  <SelectContent>
                    {side.playingIds.map((id) => (
                      <SelectItem key={id} value={id}>
                        {reserve.name} replaces {nameOf(id)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {side.substitutedOutId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    call(
                      () =>
                        fetch(`/api/matches/${matchId}/substitution`, {
                          method: "DELETE",
                          headers: json,
                          body: JSON.stringify({ entrantId: side.entrantId }),
                        }),
                      "Could not undo the substitution",
                    )
                  }
                >
                  Undo substitution ({nameOf(side.substitutedOutId)})
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
