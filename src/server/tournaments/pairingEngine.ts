import type { TournamentFormat } from "@/generated/prisma/enums";

export type MemberForPairing = {
  membershipId: string;
  skillLevel: number;
};

export type EntrantDraft = {
  memberIds: string[];
  avgSkill: number;
};

/**
 * Distributes sorted members across teams in "snake draft" order
 * (0,1,..,N-1,N-1,..,1,0,...) so each team gets a mix of high and low
 * skill players, keeping average team skill balanced.
 */
function snakeDraftTeams(
  members: MemberForPairing[],
  numTeams: number,
): EntrantDraft[] {
  const sorted = [...members].sort((a, b) => b.skillLevel - a.skillLevel);
  const teams: { memberIds: string[]; skills: number[] }[] = Array.from(
    { length: numTeams },
    () => ({ memberIds: [], skills: [] }),
  );

  let team = 0;
  let dir: 1 | -1 = 1;
  for (const m of sorted) {
    teams[team].memberIds.push(m.membershipId);
    teams[team].skills.push(m.skillLevel);
    if (dir === 1) {
      if (team === numTeams - 1) dir = -1;
      else team++;
    } else {
      if (team === 0) dir = 1;
      else team--;
    }
  }

  return teams.map((t) => ({
    memberIds: t.memberIds,
    avgSkill: t.skills.reduce((sum, s) => sum + s, 0) / t.skills.length,
  }));
}

export class InvalidTeamSizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidTeamSizeError";
  }
}

export class InvalidGroupingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidGroupingError";
  }
}

function expectedGroupSize(format: TournamentFormat, teamSize?: number): number {
  if (format === "SINGLES") return 1;
  if (format === "DOUBLES") return 2;
  if (!teamSize || teamSize < 2) {
    throw new InvalidTeamSizeError(
      "teamSize (>=2) is required for TEAM format",
    );
  }
  return teamSize;
}

/**
 * Builds entrants from an admin-submitted grouping (the finalize reshuffle)
 * instead of the auto snake draft. `groups` must exactly partition
 * `members` — every member accounted for exactly once — with each group
 * sized correctly for the format. avgSkill is computed from the real
 * skill levels of each group's members, same formula as snakeDraftTeams.
 */
export function buildEntrantsFromGroups(
  groups: string[][],
  members: MemberForPairing[],
  format: TournamentFormat,
  teamSize?: number,
): EntrantDraft[] {
  const size = expectedGroupSize(format, teamSize);
  const skillByMembershipId = new Map(
    members.map((m) => [m.membershipId, m.skillLevel]),
  );

  const seen = new Set<string>();
  for (const group of groups) {
    if (group.length !== size) {
      throw new InvalidGroupingError(
        `Each entrant must have exactly ${size} member(s) for ${format}, got a group of ${group.length}`,
      );
    }
    for (const membershipId of group) {
      if (!skillByMembershipId.has(membershipId)) {
        throw new InvalidGroupingError(
          `Membership ${membershipId} is not part of the enrolled roster`,
        );
      }
      if (seen.has(membershipId)) {
        throw new InvalidGroupingError(
          `Membership ${membershipId} appears in more than one group`,
        );
      }
      seen.add(membershipId);
    }
  }
  if (seen.size !== members.length) {
    throw new InvalidGroupingError(
      `Grouping covers ${seen.size} of ${members.length} enrolled members — every enrolled member must be in exactly one group`,
    );
  }

  return groups.map((group) => {
    const skills = group.map((id) => skillByMembershipId.get(id)!);
    return {
      memberIds: group,
      avgSkill: skills.reduce((sum, s) => sum + s, 0) / skills.length,
    };
  });
}

export function buildEntrants(
  members: MemberForPairing[],
  format: TournamentFormat,
  teamSize?: number,
): EntrantDraft[] {
  if (format === "SINGLES") {
    return members.map((m) => ({
      memberIds: [m.membershipId],
      avgSkill: m.skillLevel,
    }));
  }
  if (format === "DOUBLES") {
    return snakeDraftTeams(members, members.length / 2);
  }
  if (format === "TEAM") {
    if (!teamSize || teamSize < 2) {
      throw new InvalidTeamSizeError(
        "teamSize (>=2) is required for TEAM format",
      );
    }
    if (members.length % teamSize !== 0) {
      throw new InvalidTeamSizeError(
        `member count (${members.length}) must be evenly divisible by teamSize (${teamSize})`,
      );
    }
    return snakeDraftTeams(members, members.length / teamSize);
  }
  throw new Error(`buildEntrants does not support format: ${format}`);
}

/**
 * Pairs entrants by seeding: strongest vs weakest, spreading skill evenly
 * across round 1 (1vN, 2v(N-1), ...) rather than random/adjacent pairing.
 */
export function seedBracket(
  entrants: { id: string; avgSkill: number }[],
): Array<[string, string | null]> {
  const sorted = [...entrants].sort((a, b) => b.avgSkill - a.avgSkill);
  const n = sorted.length;
  const pairs: Array<[string, string | null]> = [];

  for (let i = 0; i < Math.floor(n / 2); i++) {
    pairs.push([sorted[i].id, sorted[n - 1 - i].id]);
  }
  if (n % 2 === 1) {
    pairs.push([sorted[Math.floor(n / 2)].id, null]);
  }

  return pairs;
}
