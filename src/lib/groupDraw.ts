import {
  buildBracket,
  MAX_GROUP_COUNT,
  type Bracket,
  type Entry,
} from "@/lib/bracketDraw";
import { generateRoundRobinSchedule } from "@/server/tournaments/roundRobinSchedule";

/**
 * Group stage plus knockout for the public bracket generator. Entries are
 * dealt into groups, each group plays a round robin, and the top entries from
 * every group go into a knockout bracket whose places are filled in by hand
 * once the groups are played ("Winner Group A").
 */

export const MIN_GROUP_SIZE = 3;

export type GroupMember = { seed: number; name: string };
export type GroupPairing = { a: GroupMember; b: GroupMember | null };
export type GroupRound = { round: number; pairings: GroupPairing[] };
export type GroupPlan = {
  name: string;
  members: GroupMember[];
  rounds: GroupRound[];
};

/** Most groups `n` entries can fill, with at least three in each. */
export function maxGroups(n: number): number {
  return Math.min(MAX_GROUP_COUNT, Math.floor(n / MIN_GROUP_SIZE));
}

/** A sensible group count (about four per group), or null if n is too small. */
export function suggestGroupCount(n: number): number | null {
  const max = maxGroups(n);
  if (max < 2) return null;
  return Math.min(max, Math.max(2, Math.round(n / 4)));
}

export function groupLetter(index: number): string {
  return String.fromCharCode(65 + index);
}

/**
 * Deals seeded entries into groups in a snake (A B C C B A A B C ...), so each
 * group gets a spread of strong and weaker entries and sizes differ by at
 * most one.
 */
export function assignGroups(seeded: Entry[], count: number): GroupMember[][] {
  const groups: GroupMember[][] = Array.from({ length: count }, () => []);
  seeded.forEach((entry, i) => {
    const row = Math.floor(i / count);
    const col = i % count;
    const index = row % 2 === 0 ? col : count - 1 - col;
    groups[index].push({ seed: i + 1, name: entry.name });
  });
  return groups;
}

/** Returns an error message if `count` groups do not fit `n` entries. */
export function groupCountError(n: number, count: number): string | null {
  const max = maxGroups(n);
  if (max < 2) {
    return `A group stage needs at least ${MIN_GROUP_SIZE * 2} entries (two groups of ${MIN_GROUP_SIZE}). Use a straight knockout for fewer.`;
  }
  if (count < 2 || count > max) {
    return `With ${n} entries you can have 2 to ${max} groups.`;
  }
  return null;
}

export function buildGroupStage(seeded: Entry[], count: number): GroupPlan[] {
  return assignGroups(seeded, count).map((members, index) => {
    const bySeed = new Map(members.map((m) => [String(m.seed), m]));
    const rounds = generateRoundRobinSchedule(members.map((m) => String(m.seed)))
      .map((round) => ({
        round: round.round,
        pairings: round.pairings.map((p) => ({
          a: bySeed.get(p.entrantAId)!,
          b: p.entrantBId === null ? null : bySeed.get(p.entrantBId)!,
        })),
      }));
    return { name: `Group ${groupLetter(index)}`, members, rounds };
  });
}

/**
 * The knockout that follows the groups, with placeholder names. Group winners
 * take the top seeds. With two going through, each winner is drawn against
 * the runner-up of a different group (A against B's runner-up, and so on).
 */
export function buildGroupKnockout(count: number, advance: number): Bracket {
  const seeds: string[] = [];
  for (let i = 0; i < count; i++) seeds.push(`Winner Group ${groupLetter(i)}`);
  if (advance === 2) {
    const partner = (i: number) => (count % 2 === 0 ? i ^ 1 : (i + 1) % count);
    const runnersUp: string[] = new Array(count);
    for (let i = 0; i < count; i++) {
      // Seed 2g - i meets winner i; fill that place with a partner group's runner-up.
      runnersUp[count - 1 - i] = `Runner-up Group ${groupLetter(partner(i))}`;
    }
    seeds.push(...runnersUp);
  }
  return buildBracket(seeds.map((name) => ({ name, skill: null })));
}
