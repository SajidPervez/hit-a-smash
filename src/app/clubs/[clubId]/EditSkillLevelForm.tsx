"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function EditSkillLevelForm({
  membershipId,
  currentSkillLevel,
}: {
  membershipId: string;
  currentSkillLevel: number;
}) {
  const router = useRouter();
  const [skillLevel, setSkillLevel] = useState(currentSkillLevel);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch(`/api/memberships/${membershipId}/skill-level`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ skillLevel }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not save",
      );
      return;
    }

    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}
    >
      <label htmlFor={`skillLevel-${membershipId}`} className="muted">
        Skill level
      </label>
      <select
        id={`skillLevel-${membershipId}`}
        value={skillLevel}
        onChange={(e) => setSkillLevel(Number(e.target.value))}
      >
        {[1, 2, 3, 4, 5].map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
      <button type="submit" disabled={submitting} aria-busy={submitting}>
        {submitting ? "Saving…" : "Save"}
      </button>
      {error && <p className="error-text">{error}</p>}
    </form>
  );
}
