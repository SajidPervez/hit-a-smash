import type { TournamentFormat } from "@/generated/prisma/enums";

import {
  defaultPairingSeed,
  findBestPairings,
  findBestTrioPairings,
  type PartnerHistory,
} from "./balancedPairing";
import type { PairingConfig } from "./pairingConfig";

export type MemberForPairing = {
  membershipId: string;
  /**
   * Stored whole-number club skill. It is what Entrant.avgSkill is averaged
   * from, and the skill used for balancing when `skill` isn't given.
   */
  skillLevel: number;
  /** Effective 1-5 skill (see computeSkillScores). Falls back to skillLevel. */
  skill?: number;
  /** 0-1 confidence in `skill`. Defaults to 1 (no uncertainty penalty). */
  confidence?: number;
};

export type EntrantDraft = {
  memberIds: string[];
  avgSkill: number;
};

/** Optional inputs for the balanced pairing of DOUBLES / TEAM entrants. */
export type PairingOptions = {
  /** Past partnerships; repeats are penalised. */
  history?: PartnerHistory;
  /** Teams the admin wants kept together. */
  lockedTeams?: string[][];
  /** Random seed; defaults to one derived from the roster, so it's deterministic. */
  seed?: number;
  config?: Partial<PairingConfig>;
  /**
   * DOUBLES with an odd roster: build one rotating trio (a team of 3 of which
   * two play each match) and pairs for everyone else.
   */
  trio?: boolean;
};

export class InvalidTeamSizeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidTeamSizeError";
  }
}

export class OddPlayerCountError extends Error {
  constructor(count: number) {
    super(
      `Cannot pair ${count} players into doubles teams — choose how to handle the extra player first`,
    );
    this.name = "OddPlayerCountError";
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
 * skill levels of each group's members.
 */
export function buildEntrantsFromGroups(
  groups: string[][],
  members: MemberForPairing[],
  format: TournamentFormat,
  teamSize?: number,
  options: { allowTrio?: boolean } = {},
): EntrantDraft[] {
  const size = expectedGroupSize(format, teamSize);
  // With the rotating-trio strategy exactly one DOUBLES team has 3 members.
  const trioGroups = options.allowTrio && format === "DOUBLES" ? 1 : 0;
  const oversized = groups.filter((g) => g.length === size + 1).length;
  const skillByMembershipId = new Map(
    members.map((m) => [m.membershipId, m.skillLevel]),
  );

  const seen = new Set<string>();
  if (trioGroups > 0 && oversized !== 1) {
    throw new InvalidGroupingError(
      "The rotating-trio strategy needs exactly one team of 3 players",
    );
  }
  for (const group of groups) {
    const isTrio = trioGroups > 0 && group.length === size + 1;
    if (group.length !== size && !isTrio) {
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

/**
 * Builds entrants from an even-sized roster. SINGLES is one member per
 * entrant. DOUBLES and TEAM are balanced by skill (see balancedPairing):
 * each team's strength leans toward its weaker member, spread between teams
 * is minimised, and repeat partnerships and low-confidence pairs are
 * penalised.
 */
export function buildEntrants(
  members: MemberForPairing[],
  format: TournamentFormat,
  teamSize?: number,
  options: PairingOptions = {},
): EntrantDraft[] {
  if (format === "SINGLES") {
    return members.map((m) => ({
      memberIds: [m.membershipId],
      avgSkill: m.skillLevel,
    }));
  }

  const size = expectedGroupSize(format, teamSize);
  if (options.trio && format === "DOUBLES" && members.length % 2 === 1) {
    return buildTrioEntrants(members, options);
  }
  if (format === "DOUBLES" && members.length % 2 !== 0) {
    throw new OddPlayerCountError(members.length);
  }
  if (format === "TEAM" && members.length % size !== 0) {
    throw new InvalidTeamSizeError(
      `member count (${members.length}) must be evenly divisible by teamSize (${size})`,
    );
  }

  const players = members.map((m) => ({
    id: m.membershipId,
    skill: m.skill ?? m.skillLevel,
    confidence: m.confidence ?? 1,
  }));
  const levelById = new Map(members.map((m) => [m.membershipId, m.skillLevel]));
  const seed =
    options.seed ?? defaultPairingSeed(players.map((p) => p.id));

  const { best } = findBestPairings({
    players,
    teamSize: size,
    history: options.history,
    lockedTeams: options.lockedTeams,
    seed,
    config: options.config,
  });

  return best.teams.map((team) => ({
    memberIds: team,
    avgSkill:
      team.reduce((total, id) => total + levelById.get(id)!, 0) / team.length,
  }));
}

function buildTrioEntrants(
  members: MemberForPairing[],
  options: PairingOptions,
): EntrantDraft[] {
  const players = members.map((m) => ({
    id: m.membershipId,
    skill: m.skill ?? m.skillLevel,
    confidence: m.confidence ?? 1,
  }));
  const levelById = new Map(members.map((m) => [m.membershipId, m.skillLevel]));
  const { best } = findBestTrioPairings({
    players,
    history: options.history,
    lockedTeams: options.lockedTeams,
    seed: options.seed ?? defaultPairingSeed(players.map((p) => p.id)),
    config: options.config,
  });
  return best.teams.map((team) => ({
    memberIds: team,
    avgSkill:
      team.reduce((total, id) => total + levelById.get(id)!, 0) / team.length,
  }));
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
