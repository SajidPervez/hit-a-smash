"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type CourtRow = {
  id: string;
  label: string;
};

/**
 * Admin card for managing a club's physical courts. Adding a court makes it
 * available for assignment to tournament matches; removing one clears any
 * match assignments pointing at it.
 */
export default function CourtManager({
  clubId,
  courts,
}: {
  clubId: string;
  courts: CourtRow[];
}) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAdding(true);

    const response = await fetch(`/api/clubs/${clubId}/courts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ label: label.trim() || undefined }),
    });

    setAdding(false);

    if (!response.ok) {
      const body = await response.json();
      setError(typeof body.error === "string" ? body.error : "Could not add");
      return;
    }

    setLabel("");
    router.refresh();
  }

  async function handleRemove(courtId: string) {
    setError(null);
    setRemovingId(courtId);
    const response = await fetch(`/api/clubs/${clubId}/courts/${courtId}`, {
      method: "DELETE",
    });
    setRemovingId(null);
    if (!response.ok && response.status !== 204) {
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string" ? body.error : "Could not remove",
      );
      return;
    }
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <span className="eyebrow">COURTS ({courts.length})</span>
        <CardTitle className="text-base font-medium">
          Venue courts for match assignments
        </CardTitle>
        <CardDescription>
          Courts you can assign to tournament matches. One court can host only
          one undecided match at a time, so assignments never overlap.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {courts.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {courts.map((court) => (
              <li
                key={court.id}
                className="flex items-center gap-2 rounded-lg border border-border bg-elevated px-3 py-1.5 text-sm"
              >
                <span className="font-medium">{court.label}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={removingId === court.id}
                  aria-busy={removingId === court.id}
                  onClick={() => handleRemove(court.id)}
                >
                  {removingId === court.id ? "Removing…" : "Remove"}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={handleAdd} className="flex flex-wrap items-center gap-2">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={`Court ${courts.length + 1}`}
            aria-label="Court name"
            className="w-48"
          />
          <Button type="submit" size="sm" disabled={adding} aria-busy={adding}>
            {adding ? "Adding…" : "Add court"}
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
