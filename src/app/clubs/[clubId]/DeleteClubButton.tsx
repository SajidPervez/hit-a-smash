"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function DeleteClubButton({ clubId }: { clubId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleConfirm() {
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/clubs/${clubId}`, {
      method: "DELETE",
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not delete club",
      );
      return;
    }

    router.push("/");
  }

  if (!confirming) {
    return (
      <button
        type="button"
        className="button-secondary"
        onClick={() => setConfirming(true)}
      >
        Delete club
      </button>
    );
  }

  return (
    <span>
      <span className="muted">Are you sure? </span>
      <button
        type="button"
        className="button-secondary"
        onClick={handleConfirm}
        disabled={submitting}
        aria-busy={submitting}
      >
        {submitting ? "Deleting…" : "Confirm delete"}
      </button>
      <button
        type="button"
        className="button-secondary"
        onClick={() => setConfirming(false)}
        disabled={submitting}
        aria-busy={submitting}
      >
        Cancel
      </button>
      {error && <p className="error-text">{error}</p>}
    </span>
  );
}
