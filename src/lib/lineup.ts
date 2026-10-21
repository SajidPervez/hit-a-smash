/**
 * Who actually played for an entrant in a match. Normally that's all of the
 * entrant's members; a rotating trio fields two of three, and an admin can
 * substitute a reserve — both are recorded as MatchLineup rows. No rows for
 * the entrant means its members played.
 */
export function playersForSide<T extends { membershipId: string }>(
  entrantId: string,
  entrantMembers: T[],
  lineups: { entrantId: string; membershipId: string }[] | undefined,
): T[] {
  const fielded = (lineups ?? []).filter((row) => row.entrantId === entrantId);
  if (fielded.length === 0) return entrantMembers;
  const ids = new Set(fielded.map((row) => row.membershipId));
  const members = entrantMembers.filter((m) => ids.has(m.membershipId));
  // A substitute isn't one of the entrant's members; callers that need only
  // ids use `fieldedIds` instead.
  return members;
}

/** Membership ids on court for an entrant in a match (includes substitutes). */
export function fieldedIds(
  entrantId: string,
  entrantMembers: { membershipId: string }[],
  lineups: { entrantId: string; membershipId: string }[] | undefined,
): string[] {
  const fielded = (lineups ?? []).filter((row) => row.entrantId === entrantId);
  return fielded.length > 0
    ? fielded.map((row) => row.membershipId)
    : entrantMembers.map((m) => m.membershipId);
}
