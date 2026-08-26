"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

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
    <span>
      <button
        type="button"
        className="button-pill"
        style={{ borderColor: "var(--danger-border)", color: "var(--danger)" }}
        onClick={handleClick}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Removing…" : "Remove"}
      </button>
      {error && <p className="error-text">{error}</p>}
    </span>
  );
}
