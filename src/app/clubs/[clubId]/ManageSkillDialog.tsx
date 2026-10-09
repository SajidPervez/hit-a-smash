"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SKILL_LEVELS, skillLevelDescription, skillLevelName } from "@/lib/skillLevels";
import { cn } from "@/lib/utils";

export type SkillEnrollmentNotice = {
  title: string;
  /** True when the tournament's draw/teams were already generated. */
  drawGenerated: boolean;
};

/**
 * One skill-management entry point. Two independent sections:
 * - Club skill (admins): the assigned level used for tournament seeding.
 *   It uses the calculated level — the average of the player's
 *   self-assessment and member ratings, rounded — unless an admin override
 *   is set. Saving a level here sets the override; clearing it returns the
 *   member to the calculated value.
 * - Your rating (everyone but the player themselves): the viewer's own
 *   1-5 assessment, upserted on submit.
 * Each section saves separately; drafts survive failed requests.
 */
export default function ManageSkillDialog({
  membershipId,
  memberName,
  triggerLabel,
  canManageClubSkill,
  canRate,
  clubSkill,
  calculatedSkill,
  skillOverride,
  myRating,
  enrollmentNotices,
}: {
  membershipId: string;
  memberName: string;
  /** Button label — "Manage skill" (admins/self) or "Rate skill" (members). */
  triggerLabel: string;
  canManageClubSkill: boolean;
  canRate: boolean;
  /** The player's current effective club skill, or null when not set. */
  clubSkill: number | null;
  /** The calculated average (rounded) when no override exists, for context. */
  calculatedSkill: number | null;
  /** The active admin override, or null. */
  skillOverride: number | null;
  /** The viewer's existing rating of this player, or null when unrated. */
  myRating: number | null;
  /** Relevant enrollments for the snapshot notice (may be empty). */
  enrollmentNotices: SkillEnrollmentNotice[];
}) {
  const router = useRouter();

  // Draft values are committed to state only via the selectors; failed
  // requests never touch them, so entered values survive errors.
  const [clubSkillDraft, setClubSkillDraft] = useState(
    clubSkill === null ? null : clubSkill,
  );
  // Mirrors the server-side override so the dialog's own display updates the
  // moment an action succeeds (the row refresh lands shortly after).
  const [activeOverride, setActiveOverride] = useState(skillOverride);
  const [ratingDraft, setRatingDraft] = useState(myRating ?? 3);
  const [savingSkill, setSavingSkill] = useState(false);
  const [clearingOverride, setClearingOverride] = useState(false);
  const [savingRating, setSavingRating] = useState(false);
  const [skillError, setSkillError] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [skillSaved, setSkillSaved] = useState(false);
  const [overrideCleared, setOverrideCleared] = useState(false);
  const [ratingSaved, setRatingSaved] = useState(false);

  const effectiveNow =
    activeOverride ?? (calculatedSkill ?? clubSkill);

  const activeNotices = enrollmentNotices.filter(
    (n) => n.drawGenerated,
  );
  const pendingNotices = enrollmentNotices.filter((n) => !n.drawGenerated);

  async function saveClubSkill() {
    if (savingSkill || clubSkillDraft === null) return;
    setSkillError(null);
    setSkillSaved(false);
    setOverrideCleared(false);
    setSavingSkill(true);

    const response = await fetch(`/api/memberships/${membershipId}/skill-level`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ skillLevel: clubSkillDraft }),
    });

    setSavingSkill(false);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setSkillError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not save the club skill",
      );
      return;
    }

    setSkillSaved(true);
    setActiveOverride(clubSkillDraft);
    // Refresh the server-rendered member rows in place — no page reload.
    router.refresh();
  }

  async function clearOverride() {
    if (clearingOverride) return;
    setSkillError(null);
    setSkillSaved(false);
    setOverrideCleared(false);
    setClearingOverride(true);

    const response = await fetch(
      `/api/memberships/${membershipId}/skill-override`,
      { method: "DELETE" },
    );

    setClearingOverride(false);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setSkillError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not clear the override",
      );
      return;
    }

    if (calculatedSkill !== null) {
      setClubSkillDraft(calculatedSkill);
    }
    setActiveOverride(null);
    setOverrideCleared(true);
    router.refresh();
  }

  async function submitRating() {
    if (savingRating) return;
    setRatingError(null);
    setRatingSaved(false);
    setSavingRating(true);

    const response = await fetch(
      `/api/memberships/${membershipId}/skill-ratings`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ skillLevel: ratingDraft }),
      },
    );

    setSavingRating(false);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setRatingError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not submit your rating",
      );
      return;
    }

    setRatingSaved(true);
    router.refresh();
  }

  const ratingLabel = myRating === null ? "Not rated yet" : `${myRating} of 5 · ${skillLevelName(myRating)}`;

  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button type="button" variant="outline" size="sm">
            {triggerLabel}
          </Button>
        }
      />
      <DialogContent
        className={cn(
          "max-h-[calc(100svh-4rem)] overflow-y-auto",
          // Mobile: a bottom sheet. Base UI centers the popup with the CSS
          // `translate` property (not `transform`), so both are reset here —
          // otherwise the sheet stays shifted up-left by half its size.
          "max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:max-w-full max-sm:max-h-[calc(100svh-5rem)] max-sm:rounded-b-none max-sm:rounded-t-xl max-sm:[translate:none] max-sm:[transform:none]",
        )}
      >
        <DialogHeader>
          <DialogTitle>{memberName} — skill</DialogTitle>
          <DialogDescription>
            {canManageClubSkill && canRate
              ? "Set the club skill used for tournament seeding, and record your own rating."
              : canManageClubSkill
                ? "Set the club skill used for tournament seeding and team balancing."
                : "Share your own assessment of this player's play level."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {canManageClubSkill && (
            <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-elevated p-3.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Club skill</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Club skill uses the calculated level — the average of the
                  player&apos;s self-assessment and member ratings, rounded to a
                  whole number — unless an admin override is set. This value is
                  what tournament seeding and team balancing use.
                </p>
              </div>
              <p className="text-sm text-foreground" aria-live="polite">
                Current club skill:{" "}
                <span className="font-semibold">
                  {effectiveNow === null
                    ? "not set"
                    : `${effectiveNow} — ${skillLevelName(effectiveNow)}`}
                </span>
                {activeOverride !== null && (
                  <span className="ml-2 rounded-md bg-gold/10 px-1.5 py-0.5 text-xs font-medium text-gold">
                    Admin override
                  </span>
                )}
              </p>
              {activeOverride !== null && calculatedSkill !== null && (
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  Calculated level without override: {calculatedSkill} —{" "}
                  {skillLevelName(calculatedSkill)}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Label
                  htmlFor={`club-skill-${membershipId}`}
                  className="text-muted-foreground"
                >
                  Level
                </Label>
                <Select
                  value={clubSkillDraft === null ? "" : String(clubSkillDraft)}
                  onValueChange={(value) => {
                    if (value !== null && value !== undefined) {
                      setClubSkillDraft(Number(value));
                      setSkillSaved(false);
                      setOverrideCleared(false);
                    }
                  }}
                >
                  <SelectTrigger
                    id={`club-skill-${membershipId}`}
                    aria-label="Club skill level"
                    className="w-44"
                  >
                    <SelectValue placeholder="Pick a level" />
                  </SelectTrigger>
                  <SelectContent>
                    {SKILL_LEVELS.map((level) => (
                      <SelectItem key={level.value} value={String(level.value)}>
                        {level.value} · {level.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {clubSkillDraft !== null && (
                  <span className="text-sm text-muted-foreground" aria-live="polite">
                    {skillLevelDescription(clubSkillDraft)}
                  </span>
                )}
              </div>
              {activeNotices.length > 0 && (
                <p className="rounded-md border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-gold">
                  This change updates the player&apos;s club skill. Existing
                  tournament draws and teams will keep their original skill
                  values.
                </p>
              )}
              {pendingNotices.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {pendingNotices.length === 1
                    ? `${pendingNotices[0].title} is still enrolling — its draw will use the updated club skill.`
                    : `${pendingNotices.length} enrolling tournaments will use the updated club skill when their draws are generated.`}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={saveClubSkill}
                  disabled={savingSkill || clubSkillDraft === null}
                  aria-busy={savingSkill}
                >
                  {savingSkill ? "Saving…" : "Save club skill"}
                </Button>
                {activeOverride !== null && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={clearOverride}
                    disabled={clearingOverride}
                    aria-busy={clearingOverride}
                  >
                    {clearingOverride ? "Clearing…" : "Clear override"}
                  </Button>
                )}
                {skillSaved && (
                  <span className="text-sm font-medium text-success" role="status">
                    Club skill saved
                  </span>
                )}
                {overrideCleared && (
                  <span className="text-sm font-medium text-success" role="status">
                    Override cleared — using the calculated level
                  </span>
                )}
                {skillError && (
                  <span className="text-sm text-destructive" role="alert">
                    {skillError}
                  </span>
                )}
              </div>
            </section>
          )}

          {canRate && (
            <section className="flex flex-col gap-2.5 rounded-lg border border-border bg-elevated p-3.5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Your rating</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  Your assessment of {memberName}. Ratings stay private — other
                  members see the average, not who rated what. Submitting a new
                  value replaces your previous one.
                </p>
              </div>
              <p className="text-sm text-foreground" aria-live="polite">
                Current rating:{" "}
                <span className={cn("font-semibold", myRating === null && "text-muted-foreground")}>
                  {ratingLabel}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Label
                  htmlFor={`your-rating-${membershipId}`}
                  className="text-muted-foreground"
                >
                  Rating
                </Label>
                <Select
                  value={String(ratingDraft)}
                  onValueChange={(value) => {
                    if (value !== null && value !== undefined) {
                      setRatingDraft(Number(value));
                      setRatingSaved(false);
                    }
                  }}
                >
                  <SelectTrigger
                    id={`your-rating-${membershipId}`}
                    aria-label="Your skill rating"
                    className="w-44"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SKILL_LEVELS.map((level) => (
                      <SelectItem key={level.value} value={String(level.value)}>
                        {level.value} · {level.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={submitRating}
                  disabled={savingRating}
                  aria-busy={savingRating}
                >
                  {savingRating
                    ? "Submitting…"
                    : myRating === null
                      ? "Submit rating"
                      : "Update rating"}
                </Button>
                {ratingSaved && (
                  <span className="text-sm font-medium text-success" role="status">
                    Rating saved
                  </span>
                )}
                {ratingError && (
                  <span className="text-sm text-destructive" role="alert">
                    {ratingError}
                  </span>
                )}
              </div>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}