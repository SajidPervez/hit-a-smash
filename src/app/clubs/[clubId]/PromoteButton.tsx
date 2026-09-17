"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

export default function PromoteButton({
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
      `/api/clubs/${clubId}/memberships/${membershipId}/promote`,
      { method: "POST" },
    );

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not promote",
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
        onClick={handleClick}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Promoting…" : "Promote"}
      </Button>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </span>
  );
}
