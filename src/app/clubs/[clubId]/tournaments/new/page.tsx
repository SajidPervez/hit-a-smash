"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";

type Format = "SINGLES" | "DOUBLES" | "TEAM";

export default function NewTournamentPage() {
  const router = useRouter();
  const { clubId } = useParams<{ clubId: string }>();
  const [format, setFormat] = useState<Format>("SINGLES");
  const [teamSize, setTeamSize] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/clubs/${clubId}/tournaments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        format === "TEAM" ? { format, teamSize } : { format },
      ),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string"
          ? body.error
          : "Could not create tournament",
      );
      return;
    }

    const body = await response.json();
    router.push(`/clubs/${clubId}/tournaments/${body.tournament.id}`);
  }

  return (
    <div className="page-shell">
      <form className="card" onSubmit={handleSubmit}>
        <h1>Create a tournament</h1>

        <div className="field">
          <label htmlFor="format">Format</label>
          <select
            id="format"
            value={format}
            onChange={(e) => setFormat(e.target.value as Format)}
          >
            <option value="SINGLES">Singles</option>
            <option value="DOUBLES">Doubles</option>
            <option value="TEAM">Team</option>
          </select>
        </div>

        {format === "TEAM" && (
          <div className="field">
            <label htmlFor="teamSize">Team size</label>
            <input
              id="teamSize"
              type="number"
              min={2}
              value={teamSize}
              onChange={(e) => setTeamSize(Number(e.target.value))}
            />
          </div>
        )}

        {error && <p className="error-text">{error}</p>}

        <button type="submit" disabled={submitting}>
          Create tournament
        </button>
      </form>
    </div>
  );
}
