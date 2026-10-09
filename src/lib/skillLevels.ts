/**
 * The club skill scale (1-5) with the level names used across the app —
 * onboarding, badges, and the Manage skill dialog all share this vocabulary.
 * The club skill itself is the average of the player's self-assessment and
 * every member rating, rounded to a whole number (see skillRatingService).
 */
export const SKILL_LEVELS = [
  {
    value: 1,
    label: "Beginner",
    description: "New to badminton — learning the basics",
  },
  {
    value: 2,
    label: "Casual",
    description: "Plays for fun, still building consistency",
  },
  {
    value: 3,
    label: "Intermediate",
    description: "Solid fundamentals, plays regularly",
  },
  {
    value: 4,
    label: "Advanced",
    description: "Strong, consistent player",
  },
  {
    value: 5,
    label: "Competitive",
    description: "Tournament-level play",
  },
] as const;

export type SkillLevel = (typeof SKILL_LEVELS)[number];

export function skillLevelName(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return SKILL_LEVELS.find((level) => level.value === value)?.label ?? null;
}

export function skillLevelDescription(value: number): string | undefined {
  return SKILL_LEVELS.find((level) => level.value === value)?.description;
}