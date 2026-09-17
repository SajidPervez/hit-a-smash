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

  const selectId = `skillLevel-${membershipId}`;

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2">
      <Label htmlFor={selectId} className="font-normal text-muted-foreground">
        Skill level
      </Label>
      <Select
        value={String(skillLevel)}
        onValueChange={(value) => setSkillLevel(Number(value))}
      >
        <SelectTrigger id={selectId} size="sm" aria-label="Skill level">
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
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
