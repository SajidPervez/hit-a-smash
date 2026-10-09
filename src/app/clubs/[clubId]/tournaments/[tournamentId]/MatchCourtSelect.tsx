"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export type CourtOption = {
  id: string;
  label: string;
};

/**
 * Admin control assigning a court to one undecided match. Courts held by
 * another undecided match are hidden from the options (and the server rejects
 * the assignment with a 409 regardless), so two matches can never share a
 * court while both are still open. Deciding a match frees its court.
 */
export default function MatchCourtSelect({
  matchId,
  courts,
  assignedCourtId,
  inUseCourtIds,
}: {
  matchId: string;
  courts: CourtOption[];
  assignedCourtId: string | null;
  /** Court ids held by undecided matches anywhere in the club. */
  inUseCourtIds: string[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inUseByOthers = new Set(
    inUseCourtIds.filter((id) => id !== assignedCourtId),
  );
  const available = courts.filter((court) => !inUseByOthers.has(court.id));

  async function handleSelect(courtId: string) {
    setError(null);
    setSaving(true);
    const response = await fetch(`/api/matches/${matchId}/court`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courtId: courtId === "none" ? null : courtId }),
    });
    setSaving(false);
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not assign the court",
      );
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Label
        htmlFor={`court-${matchId}`}
        className="font-mono text-xs text-muted-foreground"
      >
        COURT
      </Label>
      <Select
        value={assignedCourtId ?? "none"}
        onValueChange={(value) => {
          if (value !== null && value !== undefined) {
            void handleSelect(value);
          }
        }}
        disabled={saving}
      >
        <SelectTrigger
          id={`court-${matchId}`}
          size="sm"
          aria-label="Assigned court"
          className="w-40"
        >
          {/* Static children override the raw-value fallback the trigger
              shows before items register — we display the label directly. */}
          <SelectValue>
            {assignedCourtId
              ? (courts.find((c) => c.id === assignedCourtId)?.label ??
                "No court")
              : "No court"}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">No court</SelectItem>
          {available.map((court) => (
            <SelectItem key={court.id} value={court.id}>
              {court.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {saving && (
        <span className="font-mono text-xs text-muted-foreground">SAVING…</span>
      )}
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </div>
  );
}
