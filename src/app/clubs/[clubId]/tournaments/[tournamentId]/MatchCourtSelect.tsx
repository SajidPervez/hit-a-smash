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
 * Admin control assigning a court to one undecided match. Any court can be
 * chosen, including one that already has matches: matches queue on a court in
 * play order, so the schedule can be planned ahead. The server refuses an
 * assignment that would put a player on court now in two matches, and says
 * why (shown here). Putting a player straight into another match is allowed
 * with a warning.
 */
export default function MatchCourtSelect({
  matchId,
  courts,
  assignedCourtId,
}: {
  matchId: string;
  courts: CourtOption[];
  assignedCourtId: string | null;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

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
    const body = (await response.json().catch(() => null)) as {
      warnings?: unknown;
    } | null;
    setWarnings(
      Array.isArray(body?.warnings)
        ? body.warnings.filter((w): w is string => typeof w === "string")
        : [],
    );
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
          {courts.map((court) => (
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
      {warnings.map((warning) => (
        <p
          key={warning}
          role="status"
          className="w-full rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs"
        >
          {warning}
        </p>
      ))}
    </div>
  );
}
