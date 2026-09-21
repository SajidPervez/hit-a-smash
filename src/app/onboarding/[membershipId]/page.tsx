"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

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
    if (skillLevel === null) {
      setError("Choose a skill level");
      return;
    }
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
      setError(typeof body.error === "string" ? body.error : "Could not save");
      return;
    }

    const body = await response.json();
    router.push(`/clubs/${body.membership.clubId}`);
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <span className="eyebrow text-primary">PLAYER SETUP</span>
          <CardTitle as="h1" className="text-2xl">
            What&apos;s your skill level?
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            We use this to build balanced pairings and teams for tournaments.
          </p>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-5 pt-6" onSubmit={handleSubmit}>
            <RadioGroup
              className="flex flex-col gap-2"
              // Always a defined string: starting `undefined` would flip the
              // group from uncontrolled to controlled on first selection.
              value={skillLevel === null ? "" : String(skillLevel)}
              onValueChange={(value) => setSkillLevel(Number(value))}
            >
              {SKILL_LEVELS.map((level) => (
                <label
                  key={level.value}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-elevated px-4 py-3 transition-colors hover:border-primary/40",
                    "has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/10",
                  )}
                >
                  <RadioGroupItem
                    value={String(level.value)}
                    id={`skill-level-${level.value}`}
                  />
                  <Label
                    htmlFor={`skill-level-${level.value}`}
                    className="flex flex-1 cursor-pointer items-center justify-between font-normal"
                  >
                    <span className="font-medium text-foreground">
                      {level.label}
                    </span>
                    <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                      skill {level.value}
                    </span>
                  </Label>
                </label>
              ))}
            </RadioGroup>

            {error && (
              <p
                className="text-sm text-destructive"
                role="alert"
                aria-live="polite"
              >
                {error}
              </p>
            )}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? "Saving…" : "Finish"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
