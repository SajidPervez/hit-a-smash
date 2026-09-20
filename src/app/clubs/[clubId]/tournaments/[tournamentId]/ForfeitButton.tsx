"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import EntrantBadge from "@/components/EntrantBadge";
import type { EntrantBadge as EntrantBadgeType } from "@/lib/entrantColors";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function ForfeitButton({
  matchId,
  entrantAId,
  entrantAName,
  entrantBId,
  entrantBName,
  entrantABadge,
  entrantBBadge,
}: {
  matchId: string;
  entrantAId: string;
  entrantAName: string;
  entrantBId: string;
  entrantBName: string;
  entrantABadge?: EntrantBadgeType;
  entrantBBadge?: EntrantBadgeType;
}) {
  const router = useRouter();
  const [forfeitingEntrantId, setForfeitingEntrantId] = useState(entrantAId);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/matches/${matchId}/forfeit`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ forfeitingEntrantId }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not record forfeit",
      );
      return;
    }

    router.refresh();
  }

  const entrantContent = (entrantId: string) => {
    const badge = entrantId === entrantAId ? entrantABadge : entrantBBadge;
    const name = entrantId === entrantAId ? entrantAName : entrantBName;
    return (
      <span className="flex min-w-0 items-center gap-2">
        {badge && <EntrantBadge badge={badge} />}
        <span className="truncate">{name}</span>
      </span>
    );
  };

  if (!confirming) {
    return (
      <div className="flex items-center gap-2">
        <Select
          value={forfeitingEntrantId}
          onValueChange={(value) => setForfeitingEntrantId(value as string)}
        >
          <SelectTrigger aria-label="Forfeiting entrant" className="min-w-0 flex-1">
            {/* Render the entrant name ourselves — the raw value is an id. */}
            <SelectValue>
              {(value: string) => entrantContent(String(value))}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={entrantAId}>{entrantContent(entrantAId)}</SelectItem>
            <SelectItem value={entrantBId}>{entrantContent(entrantBId)}</SelectItem>
          </SelectContent>
        </Select>
        <Button
          type="button"
          variant="outline"
          onClick={() => setConfirming(true)}
          className="whitespace-nowrap"
        >
          Forfeit
        </Button>
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <span className="text-sm text-muted-foreground">Are you sure? </span>
      <Button
        type="button"
        variant="destructive"
        onClick={handleConfirm}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Forfeiting…" : "Confirm forfeit"}
      </Button>
      <Button
        type="button"
        variant="outline"
        onClick={() => setConfirming(false)}
        disabled={submitting}
        aria-busy={submitting}
      >
        Never mind
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </span>
  );
}
