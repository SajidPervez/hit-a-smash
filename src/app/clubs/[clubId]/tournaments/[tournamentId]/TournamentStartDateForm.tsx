"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Admin control for the tournament's start date. Saving a date (first set or
 * changed) emails every active member of the club in the background.
 */
export default function TournamentStartDateForm({
  tournamentId,
  currentStartsAt,
}: {
  tournamentId: string;
  /** Stored date as YYYY-MM-DD, or null. */
  currentStartsAt: string | null;
}) {
  const router = useRouter();
  const [date, setDate] = useState(currentStartsAt ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const response = await fetch(
      `/api/tournaments/${tournamentId}/start-date`,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          startsAt: date === "" ? null : date,
        }),
      },
    );

    setSaving(false);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not save the start date",
      );
      return;
    }

    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
      <Label htmlFor="tournament-start-date" className="text-muted-foreground">
        Start date
      </Label>
      <Input
        id="tournament-start-date"
        type="date"
        value={date}
        onChange={(e) => {
          setDate(e.target.value);
          setSaved(false);
        }}
        className="w-44"
      />
      <Button type="submit" size="sm" disabled={saving} aria-busy={saving}>
        {saving ? "Saving…" : "Save start date"}
      </Button>
      {saved && (
        <span className="font-mono text-xs text-success">
          SAVED · MEMBERS EMAILED
        </span>
      )}
      {error && <p className="w-full text-sm text-destructive">{error}</p>}
    </form>
  );
}
