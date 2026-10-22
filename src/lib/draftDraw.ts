import { z } from "zod";

/**
 * The draft pairing an admin chose to show members while a tournament is
 * still enrolling. Stored as JSON text on Tournament.draftDraw and holds
 * membership ids only — names are looked up when it's shown, and skill
 * scores are never part of it.
 */
export type DraftDrawData = {
  groups: string[][];
  reserveMembershipId: string | null;
  oddPlayerStrategy: string | null;
};

const draftDrawSchema = z.object({
  groups: z.array(z.array(z.string())),
  reserveMembershipId: z.string().nullable(),
  oddPlayerStrategy: z.string().nullable(),
});

export function serializeDraftDraw(draft: DraftDrawData): string {
  return JSON.stringify(draft);
}

export function parseDraftDraw(
  raw: string | null | undefined,
): DraftDrawData | null {
  if (!raw) return null;
  try {
    const parsed = draftDrawSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * A draft only describes the roster it was made for. Anyone enrolling or
 * leaving clears it, but if that ever slips through, a draft that doesn't
 * cover exactly the enrolled members is treated as unpublished rather than
 * shown to players.
 */
export function isDraftCurrent(
  draft: DraftDrawData,
  enrolledMembershipIds: string[],
): boolean {
  const covered = [
    ...draft.groups.flat(),
    ...(draft.reserveMembershipId ? [draft.reserveMembershipId] : []),
  ];
  if (covered.length !== enrolledMembershipIds.length) return false;
  const enrolled = new Set(enrolledMembershipIds);
  return covered.every((id) => enrolled.has(id)) && enrolled.size === covered.length;
}

/** The draft to show members, or null when none is published or it's stale. */
export function currentDraftDraw(
  raw: string | null | undefined,
  enrolledMembershipIds: string[],
): DraftDrawData | null {
  const draft = parseDraftDraw(raw);
  return draft && isDraftCurrent(draft, enrolledMembershipIds) ? draft : null;
}
