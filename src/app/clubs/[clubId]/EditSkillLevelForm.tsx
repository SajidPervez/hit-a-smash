"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * The player's own self-assessment control (Profile page). Editing sets the
 * member's baseline; the effective club skill — and any admin override — is
 * computed and enforced server-side, so this never overwrites one.
 */
export default function EditSkillLevelForm({
  membershipId,
  currentSkillLevel,
  label = "Skill level",
  helperText,
}: {
  membershipId: string;
  currentSkillLevel: number;
  label?: string;
  helperText?: string;
}) {
  const router = useRouter();
  const [skillLevel, setSkillLevel] = useState(currentSkillLevel);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);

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

    setSaved(true);
    router.refresh();
  }

  const selectId = `skillLevel-${membershipId}`;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={selectId} className="font-normal text-muted-foreground">
          {label}
        </Label>
        <Select
          value={String(skillLevel)}
          onValueChange={(value) => {
            setSkillLevel(Number(value));
            setSaved(false);
          }}
        >
          <SelectTrigger id={selectId} size="sm" aria-label={label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[1, 2, 3, 4, 5].map((level) => (
              <SelectItem key={level} value={String(level)}>
                {level}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" disabled={submitting} aria-busy={submitting}>
          {submitting ? "Saving…" : "Save"}
        </Button>
        {saved && (
          <span className="text-sm font-medium text-success" role="status">
            Saved
          </span>
        )}
      </div>
      {helperText && (
        <p className="max-w-prose text-sm text-muted-foreground">{helperText}</p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}