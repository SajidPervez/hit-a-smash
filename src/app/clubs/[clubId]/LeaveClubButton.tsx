"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LeaveClubButton({ clubId }: { clubId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleClick() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/clubs/${clubId}/leave`, {
      method: "POST",
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not leave club",
      );
      return;
    }

    router.push("/");
  }

  return (
    <span>
      <button
        type="button"
        className="button-secondary"
        onClick={handleClick}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Leaving…" : "Leave club"}
      </button>
      {error && <p className="error-text">{error}</p>}
    </span>
  );
}
