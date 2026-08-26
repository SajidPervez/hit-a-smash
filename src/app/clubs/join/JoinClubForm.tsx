"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function JoinClubForm() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch("/api/clubs/join", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inviteCode }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not join club",
      );
      return;
    }

    const body = await response.json();
    if (body.membership.status === "PENDING") {
      router.push(`/onboarding/${body.membership.id}`);
    } else {
      router.push(`/clubs/${body.membership.clubId}`);
    }
  }

  return (
    <div className="page-shell">
      <form className="card" onSubmit={handleSubmit}>
        <div>
          <Link href="/clubs" className="back-link">
            ← All your clubs
          </Link>
          <h1 style={{ marginTop: "0.5rem" }}>Join a club</h1>
        </div>

        <div className="field">
          <label htmlFor="inviteCode">Invite code</label>
          <input
            id="inviteCode"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            className="mono"
            style={{ fontSize: "0.9375rem", letterSpacing: "0.1em" }}
            required
          />
        </div>

        {error && <p className="error-text">{error}</p>}

        <button type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? "Joining…" : "Join club"}
        </button>
      </form>
    </div>
  );
}
