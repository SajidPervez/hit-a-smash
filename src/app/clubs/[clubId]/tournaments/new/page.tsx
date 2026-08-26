"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

type Format = "SINGLES" | "DOUBLES" | "TEAM";
type Structure = "SINGLE_ELIMINATION" | "GROUP_KNOCKOUT";

export default function NewTournamentPage() {
  const router = useRouter();
  const { clubId } = useParams<{ clubId: string }>();
  const [format, setFormat] = useState<Format>("SINGLES");
  const [teamSize, setTeamSize] = useState(3);
  const [structure, setStructure] = useState<Structure>("SINGLE_ELIMINATION");
  const [knockoutCutoff, setKnockoutCutoff] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/clubs/${clubId}/tournaments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        format,
        ...(format === "TEAM" ? { teamSize } : {}),
        ...(structure === "GROUP_KNOCKOUT" ? { structure, knockoutCutoff } : {}),
      }),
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
        <div>
          <Link href={`/clubs/${clubId}`} className="back-link">
            ← Back to club
          </Link>
          <h1 style={{ marginTop: "0.5rem" }}>Create tournament</h1>
        </div>

        <div className="field">
          <label id="format-label">Format</label>
          <div className="format-picker" role="radiogroup" aria-labelledby="format-label">
            {(["SINGLES", "DOUBLES", "TEAM"] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={format === f}
                className={`format-option${format === f ? " selected" : ""}`}
                onClick={() => setFormat(f)}
              >
                {f}
              </button>
            ))}
          </div>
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

        <div className="field">
          <label id="structure-label">Structure</label>
          <div className="format-picker" role="radiogroup" aria-labelledby="structure-label">
            {(
              [
                { value: "SINGLE_ELIMINATION", label: "SINGLE ELIMINATION" },
                { value: "GROUP_KNOCKOUT", label: "GROUP + KNOCKOUT" },
              ] as const
            ).map((s) => (
              <button
                key={s.value}
                type="button"
                role="radio"
                aria-checked={structure === s.value}
                className={`format-option${structure === s.value ? " selected" : ""}`}
                onClick={() => setStructure(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {structure === "GROUP_KNOCKOUT" && (
          <div className="field">
            <label id="cutoff-label">Knockout cutoff</label>
            <div className="format-picker" role="radiogroup" aria-labelledby="cutoff-label">
              {([2, 4, 8, 16] as const).map((cutoff) => (
                <button
                  key={cutoff}
                  type="button"
                  role="radio"
                  aria-checked={knockoutCutoff === cutoff}
                  className={`format-option${knockoutCutoff === cutoff ? " selected" : ""}`}
                  onClick={() => setKnockoutCutoff(cutoff)}
                >
                  {cutoff}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="muted" style={{ lineHeight: 1.5 }}>
          Active members will enroll themselves once the tournament is
          created. You finalize it when the roster&apos;s ready — Round 1 is
          generated at that point, not before.
          {structure === "GROUP_KNOCKOUT" &&
            ` Entrants play a round-robin group stage first; the top ${knockoutCutoff} finishers then move into a seeded knockout bracket.`}
        </p>

        {error && <p className="error-text">{error}</p>}

        <button type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? "Creating…" : "Create tournament"}
        </button>
      </form>
    </div>
  );
}
