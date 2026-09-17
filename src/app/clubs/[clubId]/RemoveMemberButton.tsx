"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

export default function RemoveMemberButton({
  clubId,
  membershipId,
}: {
  clubId: string;
  membershipId: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleClick() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(
      `/api/clubs/${clubId}/memberships/${membershipId}`,
      { method: "DELETE" },
    );

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not remove",
      );
      return;
    }

    router.refresh();
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
        onClick={handleClick}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Removing…" : "Remove"}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </span>
  );
}
