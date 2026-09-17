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

export default function ForfeitButton({
  matchId,
  entrantAId,
  entrantAName,
  entrantBId,
  entrantBName,
}: {
  matchId: string;
  entrantAId: string;
  entrantAName: string;
  entrantBId: string;
  entrantBName: string;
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

  if (!confirming) {
    return (
      <div className="flex items-center gap-2">
        <Select
          value={forfeitingEntrantId}
          onValueChange={(value) => setForfeitingEntrantId(value as string)}
        >
          <SelectTrigger aria-label="Forfeiting entrant" className="flex-1">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={entrantAId}>{entrantAName}</SelectItem>
            <SelectItem value={entrantBId}>{entrantBName}</SelectItem>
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
