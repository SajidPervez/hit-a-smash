"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PencilIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_TEAM_NAME_LENGTH } from "@/lib/teamName";

/**
 * Lets a team's own members (and club admins) give the team a name, or change
 * or clear it. The server checks who may do this; this control is shown only
 * to people who can.
 */
export default function EntrantNameEditor({
  entrantId,
  name,
}: {
  entrantId: string;
  name: string | null;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: string | null) {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/entrants/${entrantId}/name`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: next }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const message =
          body && typeof body === "object" && "error" in body
            ? (body as { error: unknown }).error
            : null;
        setError(typeof message === "string" ? message : "Could not save the name");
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
        className="mt-1.5 -ml-2 h-7 px-2 text-xs text-muted-foreground"
        onClick={() => {
          setValue(name ?? "");
          setEditing(true);
        }}
      >
        <PencilIcon className="size-3" />
        {name ? "Rename team" : "Name your team"}
      </Button>
    );
  }

  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save(value);
      }}
    >
      <label className="sr-only" htmlFor={`team-name-${entrantId}`}>
        Team name
      </label>
      <input
        id={`team-name-${entrantId}`}
        value={value}
        maxLength={MAX_TEAM_NAME_LENGTH}
        autoFocus
        onChange={(event) => setValue(event.target.value)}
        placeholder="e.g. Net Ninjas"
        className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm"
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
        {name && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() => void save(null)}
          >
            Remove name
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
