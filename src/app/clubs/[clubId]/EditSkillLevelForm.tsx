"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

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
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <Label htmlFor={`skillLevel-${membershipId}`} className="muted font-normal">
        Skill level
      </Label>
      <select
        id={`skillLevel-${membershipId}`}
        value={skillLevel}
        onChange={(e) => setSkillLevel(Number(e.target.value))}
        className="border-input bg-transparent h-9 rounded-md border px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
      >
        {[1, 2, 3, 4, 5].map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={submitting} aria-busy={submitting}>
        {submitting ? "Saving…" : "Save"}
      </Button>
      {error && <p className="error-text">{error}</p>}
    </form>
  );
}
