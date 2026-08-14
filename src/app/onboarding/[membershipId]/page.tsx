"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";

const SKILL_LEVELS = [
  { value: 1, label: "Beginner" },
  { value: 2, label: "Casual" },
  { value: 3, label: "Intermediate" },
  { value: 4, label: "Advanced" },
  { value: 5, label: "Competitive" },
];

export default function OnboardingPage() {
  const router = useRouter();
  const { membershipId } = useParams<{ membershipId: string }>();
  const [skillLevel, setSkillLevel] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (skillLevel === null) return;
    setError(null);
    setSubmitting(true);

    const response = await fetch("/api/onboarding", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ membershipId, skillLevel }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not save",
      );
      return;
    }

    const body = await response.json();
    router.push(`/clubs/${body.membership.clubId}`);
  }

  return (
    <div className="page-shell">
      <form className="card" onSubmit={handleSubmit}>
        <h1>What&apos;s your skill level?</h1>
        <p className="muted">
          We use this to build balanced pairings and teams for tournaments.
        </p>

        <div className="field">
          {SKILL_LEVELS.map((level) => (
            <label key={level.value} style={{ flexDirection: "row", gap: "0.5rem" }}>
              <input
                type="radio"
                name="skillLevel"
                value={level.value}
                checked={skillLevel === level.value}
                onChange={() => setSkillLevel(level.value)}
              />
              {level.label}
            </label>
          ))}
        </div>

        {error && <p className="error-text">{error}</p>}

        <button type="submit" disabled={submitting || skillLevel === null}>
          Finish
        </button>
      </form>
    </div>
  );
}
