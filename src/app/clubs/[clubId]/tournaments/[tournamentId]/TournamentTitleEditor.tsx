"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Admin control to rename a tournament at any stage. The title itself is
 * rendered by the page; this adds a small "Rename" button that swaps in an
 * input. The server checks that the caller is a club admin.
 */
export default function TournamentTitleEditor({
  tournamentId,
  title,
}: {
  tournamentId: string;
  title: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/title`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: value }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const message =
          body && typeof body === "object" && "error" in body
            ? (body as { error: unknown }).error
            : null;
        setError(typeof message === "string" ? message : "Could not rename the tournament");
        return;
      }
      setEditing(false);
      router.refresh();
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="mt-1 -ml-2 h-7 px-2 text-xs text-muted-foreground"
        onClick={() => {
          setValue(title);
          setError(null);
          setEditing(true);
        }}
      >
        <PencilIcon className="size-3" />
        Rename tournament
      </Button>
    );
  }

  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="sr-only" htmlFor={`tournament-title-${tournamentId}`}>
        Tournament name
      </label>
      <input
        id={`tournament-title-${tournamentId}`}
        value={value}
        maxLength={100}
        autoFocus
        onChange={(event) => setValue(event.target.value)}
        className="h-10 w-full max-w-md rounded-lg border border-border bg-background px-3 text-base"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={saving} aria-busy={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={saving}
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
        >
          Cancel
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
