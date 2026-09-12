"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  getKnockoutCutoffs,
  getMaximumEntrants,
  getPreferredKnockoutCutoff,
  getRequiredMembersForCutoff,
} from "@/lib/tournamentCapacity";

type Format = "SINGLES" | "DOUBLES" | "TEAM";
type Structure = "SINGLE_ELIMINATION" | "GROUP_KNOCKOUT";

async function getCreateTournamentError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    // The framework can return an empty or non-JSON error response for an
    // unhandled server exception. Keep the form usable in that case.
  }

  return response.status >= 500
    ? "Could not create tournament. The server returned an error."
    : "Could not create tournament.";
}

export default function NewTournamentForm({
  clubId,
  activeMemberCount,
}: {
  clubId: string;
  activeMemberCount: number;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(() =>
    `${new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
    }).format(new Date())} Tournament`,
  );
  const [format, setFormat] = useState<Format>("SINGLES");
  const [teamSize, setTeamSize] = useState(3);
  const [structure, setStructure] = useState<Structure>("SINGLE_ELIMINATION");
  const [knockoutCutoff, setKnockoutCutoff] = useState(
    () => getPreferredKnockoutCutoff(activeMemberCount) ?? 2,
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const maxPossibleEntrants = getMaximumEntrants(
    activeMemberCount,
    format,
    teamSize,
  );
  const cutoffOptions = getKnockoutCutoffs(maxPossibleEntrants);
  const selectedKnockoutCutoff =
    cutoffOptions.includes(knockoutCutoff)
      ? knockoutCutoff
      : getPreferredKnockoutCutoff(maxPossibleEntrants) ?? 2;
  const effectiveStructure =
    structure === "GROUP_KNOCKOUT" && cutoffOptions.length === 0
      ? "SINGLE_ELIMINATION"
      : structure;


  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/clubs/${clubId}/tournaments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          format,
          ...(format === "TEAM" ? { teamSize } : {}),
          ...(effectiveStructure === "GROUP_KNOCKOUT"
            ? { structure: effectiveStructure, knockoutCutoff: selectedKnockoutCutoff }
            : {}),
        }),
      });

      if (!response.ok) {
        setError(await getCreateTournamentError(response));
        return;
      }

      try {
        const body = (await response.json()) as {
          tournament?: { id?: unknown };
        };
        if (typeof body.tournament?.id !== "string") {
          setError("Could not create tournament. The server returned an invalid response.");
          return;
        }
        router.push(`/clubs/${clubId}/tournaments/${body.tournament.id}`);
      } catch {
        setError("Could not create tournament. The server returned an invalid response.");
      }
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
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
          <label htmlFor="title">Tournament title</label>
          <input
            id="title"
            name="title"
            type="text"
            value={title}
            maxLength={100}
            onChange={(e) => setTitle(e.target.value)}
            required
          />
          <span className="muted" style={{ fontSize: "0.75rem" }}>
            Change the suggested month/year title if you want.
          </span>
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
                aria-checked={effectiveStructure === s.value}
                aria-disabled={
                  s.value === "GROUP_KNOCKOUT" && cutoffOptions.length === 0
                }
                disabled={
                  s.value === "GROUP_KNOCKOUT" && cutoffOptions.length === 0
                }
                className={`format-option${effectiveStructure === s.value ? " selected" : ""}`}
                onClick={() => setStructure(s.value)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {cutoffOptions.length === 0 && (
          <p className="muted" style={{ lineHeight: 1.5 }}>
            Group + knockout needs at least 2 possible entrants in this
            format. Add more active members or use single elimination.
          </p>
        )}

        {effectiveStructure === "GROUP_KNOCKOUT" && (
          <div className="field">
            <label id="cutoff-label">Knockout cutoff</label>
            <div className="format-picker" role="radiogroup" aria-labelledby="cutoff-label">
              {cutoffOptions.map((cutoff) => (
                <button
                  key={cutoff}
                  type="button"
                  role="radio"
                  aria-checked={selectedKnockoutCutoff === cutoff}
                  className={`format-option${selectedKnockoutCutoff === cutoff ? " selected" : ""}`}
                  onClick={() => setKnockoutCutoff(cutoff)}
                >
                  {cutoff}
                </button>
              ))}
            </div>
            <span className="muted" style={{ fontSize: "0.75rem", lineHeight: 1.5 }}>
              With {activeMemberCount} active {format.toLowerCase()} players, this
              supports up to {maxPossibleEntrants} entrants. Cutoff {selectedKnockoutCutoff}
              requires at least{" "}
              {getRequiredMembersForCutoff(selectedKnockoutCutoff, format, teamSize)} enrolled
              players.
            </span>
          </div>
        )}

        <p className="muted" style={{ lineHeight: 1.5 }}>
          Active members will enroll themselves once the tournament is
          created. You finalize it when the roster&apos;s ready — Round 1 is
          generated at that point, not before.
          {effectiveStructure === "GROUP_KNOCKOUT" &&
            ` Entrants play a round-robin group stage first; the top ${selectedKnockoutCutoff} finishers then move into a seeded knockout bracket.`}
        </p>

        {error && <p className="error-text">{error}</p>}

        <button type="submit" disabled={submitting} aria-busy={submitting}>
          {submitting ? "Creating…" : "Create tournament"}
        </button>
      </form>
    </div>
  );
}
