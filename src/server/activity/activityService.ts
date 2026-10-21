import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  ActivityType,
  MatchSide,
  ReactionType,
  TournamentStatus,
} from "@/generated/prisma/enums";
import { roundLabel } from "@/lib/rounds";

/**
 * Club activity feed: events are generated idempotently from saved domain
 * updates (recorded results, tournament status changes) — never from live
 * gameplay or UI rendering. Every event carries a deterministic dedupeKey
 * so retries, corrections, and delayed entries stay safe. See the
 * activity-feed MVP plan.
 */

type Badge = { type: string; label: string };
export type ActivityFreshness = "NEW" | "UPDATED" | "SEEN";

const MATCH_COUNT_MILESTONES = [1, 10, 25, 50];
const WIN_STREAK_MILESTONES = [3, 5];
const PARTNERSHIP_WIN_MILESTONES = [5, 10, 25];
const PARTNERSHIP_STREAK_MILESTONES = [5];

// ---------------------------------------------------------------------------
// Generic upsert
// ---------------------------------------------------------------------------

async function upsertEvent(
  db: {
    activityEvent: Prisma.ActivityEventDelegate;
  },
  input: {
    dedupeKey: string;
    clubId: string;
    type: ActivityType;
    matchId?: string | null;
    tournamentId?: string | null;
    membershipId?: string | null;
    metadata?: Prisma.InputJsonValue;
  },
) {
  const existing = await db.activityEvent.findUnique({
    where: { dedupeKey: input.dedupeKey },
  });
  if (existing) {
    // Corrections update the existing card (reactions stay attached) but the
    // displayed time keeps representing when the activity was first recorded.
    // Reaction changes never call this path, so they cannot make a card fresh.
    const nextMetadata = input.metadata ?? null;
    if (JSON.stringify(existing.metadata) !== JSON.stringify(nextMetadata)) {
      await db.activityEvent.update({
        where: { id: existing.id },
        data: {
          metadata: input.metadata ?? undefined,
          lastMeaningfulUpdateAt: new Date(),
        },
      });
    }
    return existing;
  }
  return db.activityEvent.create({
    data: {
      clubId: input.clubId,
      type: input.type,
      matchId: input.matchId ?? null,
      tournamentId: input.tournamentId ?? null,
      membershipId: input.membershipId ?? null,
      metadata: input.metadata ?? undefined,
      dedupeKey: input.dedupeKey,
    },
  });
}

// ---------------------------------------------------------------------------
// Match result card + badges
// ---------------------------------------------------------------------------

type DecidedMatchInput = {
  id: string;
  tournamentId: string;
  round: number;
  stage: "GROUP" | "KNOCKOUT" | null;
  entrantAId: string;
  entrantBId: string | null;
  winnerId: string | null;
  scoreA: number | null;
  scoreB: number | null;
  forfeited?: boolean;
};

/** 🔥 Win streak for the winning entrant (consecutive decided wins). */
async function entrantWinStreak(
  db: { match: Prisma.MatchDelegate },
  entrantId: string,
): Promise<number> {
  const recent = await db.match.findMany({
    where: {
      OR: [{ entrantAId: entrantId }, { entrantBId: entrantId }],
      winnerId: { not: null },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 12,
    select: { winnerId: true },
  });
  let streak = 0;
  for (const match of recent) {
    if (match.winnerId !== entrantId) break;
    streak += 1;
  }
  return streak;
}

function computeBadges(input: {
  badges: Badge[];
  match: DecidedMatchInput;
  games: Array<{ gameNumber: number; scoreA: number; scoreB: number; winnerSide: MatchSide }>;
  matchesInRound: number;
  winStreak: number;
}): void {
  // 🏆 Final — the only match left in its round.
  if (input.matchesInRound === 1) {
    input.badges.push({ type: "FINAL", label: "Final" });
  }
  // 😮 Close game — any game decided by a very small margin.
  const close =
    input.games.length > 0
      ? input.games.some(
          (g) =>
            Math.abs(g.scoreA - g.scoreB) <= 2 &&
            Math.max(g.scoreA, g.scoreB) >= 21,
        )
      : input.match.scoreA !== null &&
        input.match.scoreB !== null &&
        Math.abs(input.match.scoreA - input.match.scoreB) <= 2 &&
        Math.max(input.match.scoreA, input.match.scoreB) >= 21;
  if (close) {
    input.badges.push({ type: "CLOSE_GAME", label: "Close game" });
  }
  // 🔄 Comeback — lost game 1, still won the match (best-of-3 only).
  if (
    input.games.length >= 3 &&
    input.match.winnerId &&
    ((input.games[0].winnerSide === "A" && input.match.winnerId === input.match.entrantBId) ||
      (input.games[0].winnerSide === "B" && input.match.winnerId === input.match.entrantAId))
  ) {
    input.badges.push({ type: "COMEBACK", label: "Comeback" });
  }
  // 🔥 Win streak — 3+ consecutive decided wins for the winning entrant.
  if (input.winStreak >= 3) {
    input.badges.push({ type: "WIN_STREAK", label: `${input.winStreak} Win Streak` });
  }
}

type FeedUser = { name: string; avatarUrl: string | null };

/** The players shown for one side of a match: the lineup if one was set, else all members. */
function feedPlayers(
  match: {
    lineups: {
      entrantId: string;
      membershipId: string;
      membership: { user: FeedUser };
    }[];
  },
  entrantId: string,
  members: { membershipId: string; membership: { user: FeedUser } }[],
) {
  const fielded = match.lineups.filter((l) => l.entrantId === entrantId);
  const source =
    fielded.length > 0
      ? fielded.map((l) => ({ membershipId: l.membershipId, user: l.membership.user }))
      : members.map((m) => ({ membershipId: m.membershipId, user: m.membership.user }));
  return source.map((p) => ({
    membershipId: p.membershipId,
    name: p.user.name,
    avatarUrl: p.user.avatarUrl,
  }));
}

/**
 * Upserts the MATCH_COMPLETED activity for a decided match (create on first
 * decision, update on corrections — reactions stay attached either way).
 * Also recomputes player and partnership milestones.
 */
export async function upsertMatchCompletedActivity(
  db: {
    match: Prisma.MatchDelegate;
    activityEvent: Prisma.ActivityEventDelegate;
  },
  match: DecidedMatchInput,
): Promise<void> {
  if (!match.winnerId) return;
  const full = await db.match.findUniqueOrThrow({
    where: { id: match.id },
    include: {
      tournament: { select: { clubId: true, title: true, format: true } },
      entrantA: {
        include: {
          members: { include: { membership: { include: { user: true } } } },
        },
      },
      entrantB: {
        include: {
          members: { include: { membership: { include: { user: true } } } },
        },
      },
      games: { orderBy: { gameNumber: "asc" } },
      lineups: { include: { membership: { include: { user: true } } } },
    },
  });
  if (!full.entrantB) return;

  const winnerEntrant =
    full.winnerId === full.entrantAId ? full.entrantA : full.entrantB;
  // Who was actually on court for a side: a rotating trio fields two of
  // three, and a reserve may have been substituted in (see MatchLineup).
  const playersOf = (entrant: typeof full.entrantA) => {
    const fielded = full.lineups.filter((l) => l.entrantId === entrant.id);
    return fielded.length > 0
      ? fielded.map((l) => ({ membershipId: l.membershipId, name: l.membership.user.name }))
      : entrant.members.map((m) => ({
          membershipId: m.membershipId,
          name: m.membership.user.name,
        }));
  };
  const winnerMembers = playersOf(winnerEntrant).map((p) => p.membershipId);
  const namesOf = (entrant: typeof full.entrantA) =>
    playersOf(entrant)
      .map((p) => p.name)
      .join(" & ");

  const matchesInRound = await db.match.count({
    where: {
      tournamentId: full.tournamentId,
      round: full.round,
      ...(full.stage !== null ? { stage: full.stage } : {}),
    },
  });
  const winStreak = await entrantWinStreak(db, winnerEntrant.id);

  const badges: Badge[] = [];
  computeBadges({
    badges,
    match: {
      id: full.id,
      tournamentId: full.tournamentId,
      round: full.round,
      stage: full.stage,
      entrantAId: full.entrantAId,
      entrantBId: full.entrantBId,
      winnerId: full.winnerId,
      scoreA: full.scoreA,
      scoreB: full.scoreB,
    },
    games: full.games.map((g) => ({
      gameNumber: g.gameNumber,
      scoreA: g.scoreA,
      scoreB: g.scoreB,
      winnerSide: g.winnerSide,
    })),
    matchesInRound,
    winStreak,
  });

  const metadata: Prisma.InputJsonValue = {
    tournamentTitle: full.tournament.title,
    tournamentFormat: full.tournament.format,
    round: full.round,
    stage: full.stage,
    roundLabel:
      full.stage === "GROUP"
        ? `Group · Round ${full.round}`
        : roundLabel(matchesInRound),
    entrantAName: namesOf(full.entrantA),
    entrantBName: namesOf(full.entrantB),
    winnerName: namesOf(winnerEntrant),
    entrantAMembers: playersOf(full.entrantA).map((p) => p.membershipId),
    entrantBMembers: playersOf(full.entrantB).map((p) => p.membershipId),
    winnerMembers,
    scores:
      full.games.length > 0
        ? full.games.map((g) => ({ scoreA: g.scoreA, scoreB: g.scoreB }))
        : full.scoreA !== null && full.scoreB !== null
          ? [{ scoreA: full.scoreA, scoreB: full.scoreB }]
          : [],
    badges,
    forfeited: match.forfeited === true,
  };

  await upsertEvent(db, {
    dedupeKey: `match-completed:${full.id}`,
    clubId: full.tournament.clubId,
    type: ActivityType.MATCH_COMPLETED,
    matchId: full.id,
    tournamentId: full.tournamentId,
    metadata,
  });

  await recomputeMatchMilestones(db, {
    clubId: full.tournament.clubId,
    winnerEntrantId: winnerEntrant.id,
    winnerMembers,
    participants: [
      ...playersOf(full.entrantA).map((p) => p.membershipId),
      ...playersOf(full.entrantB).map((p) => p.membershipId),
    ],
  });
}

/** A correction that reopens a match (removes its winner) withdraws the card. */
export async function deleteMatchActivity(
  db: { activityEvent: Prisma.ActivityEventDelegate },
  matchId: string,
): Promise<void> {
  await db.activityEvent.deleteMany({
    where: { dedupeKey: `match-completed:${matchId}` },
  });
}

// ---------------------------------------------------------------------------
// Milestones
// ---------------------------------------------------------------------------

async function matchesPlayedBy(db: { match: Prisma.MatchDelegate }, membershipId: string, clubId: string): Promise<number> {
  const entrants = await prisma.entrantMember.findMany({
    where: { membershipId },
    select: { entrantId: true },
  });
  const entrantIds = entrants.map((e) => e.entrantId);
  if (entrantIds.length === 0) return 0;
  return db.match.count({
    where: {
      winnerId: { not: null },
      tournament: { clubId },
      OR: [{ entrantAId: { in: entrantIds } }, { entrantBId: { in: entrantIds } }],
    },
  });
}

async function membershipWinStreak(db: { match: Prisma.MatchDelegate }, membershipId: string, clubId: string): Promise<number> {
  const entrants = await prisma.entrantMember.findMany({
    where: { membershipId },
    select: { entrantId: true },
  });
  const entrantIds = entrants.map((e) => e.entrantId);
  if (entrantIds.length === 0) return 0;
  const recent = await db.match.findMany({
    where: {
      tournament: { clubId },
      winnerId: { not: null },
      OR: [{ entrantAId: { in: entrantIds } }, { entrantBId: { in: entrantIds } }],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 10,
    select: { winnerId: true },
  });
  let streak = 0;
  for (const match of recent) {
    const won =
      (match.winnerId !== null &&
        entrantIds.includes(match.winnerId));
    if (!won) break;
    streak += 1;
  }
  return streak;
}

async function partnershipWinsTogether(db: { match: Prisma.MatchDelegate }, memberA: string, memberB: string, clubId: string): Promise<number> {
  const sharedEntrants = await prisma.entrantMember.findMany({
    where: { membershipId: memberA },
    select: { entrantId: true },
  });
  const entrantIds = sharedEntrants.map((e) => e.entrantId);
  if (entrantIds.length === 0) return 0;
  return db.match.count({
    where: {
      tournament: { clubId },
      winnerId: { not: null },
      entrantAId: { in: entrantIds },
      winner: { members: { some: { membershipId: memberB } } },
    },
  });
}

async function partnershipStreakTogether(db: { match: Prisma.MatchDelegate }, memberA: string, memberB: string, clubId: string): Promise<number> {
  const sharedEntrants = await prisma.entrantMember.findMany({
    where: { membershipId: memberA },
    select: { entrantId: true },
  });
  const entrantIds = sharedEntrants.map((e) => e.entrantId);
  if (entrantIds.length === 0) return 0;
  const recent = await db.match.findMany({
    where: {
      tournament: { clubId },
      winnerId: { not: null },
      OR: [{ entrantAId: { in: entrantIds } }, { entrantBId: { in: entrantIds } }],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 10,
    select: {
      winnerId: true,
      entrantAId: true,
      entrantBId: true,
      winner: { select: { members: { select: { membershipId: true } } } },
    },
  });
  let streak = 0;
  for (const match of recent) {
    const winnerHasBoth =
      match.winnerId !== null &&
      match.winner !== null &&
      match.winner.members.some((m) => m.membershipId === memberB);
    if (!winnerHasBoth) break;
    streak += 1;
  }
  return streak;
}

/** Recomputes player + partnership milestones after a match is decided. */
export async function recomputeMatchMilestones(
  db: {
    activityEvent: Prisma.ActivityEventDelegate;
    match: Prisma.MatchDelegate;
  },
  input: {
    clubId: string;
    winnerEntrantId: string;
    winnerMembers: string[];
    participants: string[];
  },
): Promise<void> {
  const memberNames = new Map<string, string>();
  if (input.participants.length > 0) {
    const memberships = await prisma.membership.findMany({
      where: { id: { in: input.participants } },
      include: { user: { select: { name: true } } },
    });
    for (const m of memberships) {
      memberNames.set(m.id, m.user.name);
    }
  }

  for (const membershipId of input.participants) {
    const played = await matchesPlayedBy(db, membershipId, input.clubId);
    for (const threshold of MATCH_COUNT_MILESTONES) {
      if (played >= threshold) {
        await upsertEvent(db, {
          dedupeKey: `player-match-count:${membershipId}:${threshold}`,
          clubId: input.clubId,
          type: ActivityType.PLAYER_MILESTONE,
          membershipId,
          metadata: {
            milestone: "MATCH_COUNT",
            value: threshold,
            memberName: memberNames.get(membershipId) ?? "A player",
          },
        });
      }
    }
  }

  for (const membershipId of input.winnerMembers) {
    const streak = await membershipWinStreak(db, membershipId, input.clubId);
    for (const threshold of WIN_STREAK_MILESTONES) {
      if (streak >= threshold) {
        await upsertEvent(db, {
          dedupeKey: `player-win-streak:${membershipId}:${threshold}`,
          clubId: input.clubId,
          type: ActivityType.PLAYER_MILESTONE,
          membershipId,
          metadata: {
            milestone: "WIN_STREAK",
            value: threshold,
            memberName: memberNames.get(membershipId) ?? "A player",
          },
        });
      }
    }
  }

  if (input.winnerMembers.length >= 2) {
    const [memberA, memberB] = [...input.winnerMembers].sort();
    const winsTogether = await partnershipWinsTogether(db, memberA, memberB, input.clubId);
    for (const threshold of PARTNERSHIP_WIN_MILESTONES) {
      if (winsTogether >= threshold) {
        await upsertEvent(db, {
          dedupeKey: `partnership-wins:${memberA}:${memberB}:${threshold}`,
          clubId: input.clubId,
          type: ActivityType.PARTNERSHIP_MILESTONE,
          membershipId: memberA,
          metadata: {
            milestone: "PARTNERSHIP_WINS",
            value: threshold,
            membershipIds: [memberA, memberB],
            memberNames: [
              memberNames.get(memberA) ?? "A player",
              memberNames.get(memberB) ?? "A player",
            ],
          },
        });
      }
    }
    const streakTogether = await partnershipStreakTogether(db, memberA, memberB, input.clubId);
    for (const threshold of PARTNERSHIP_STREAK_MILESTONES) {
      if (streakTogether >= threshold) {
        await upsertEvent(db, {
          dedupeKey: `partnership-streak:${memberA}:${memberB}`,
          clubId: input.clubId,
          type: ActivityType.PARTNERSHIP_MILESTONE,
          membershipId: memberA,
          metadata: {
            milestone: "PARTNERSHIP_STREAK",
            value: threshold,
            membershipIds: [memberA, memberB],
            memberNames: [
              memberNames.get(memberA) ?? "A player",
              memberNames.get(memberB) ?? "A player",
            ],
          },
        });
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Skill-change events
// ---------------------------------------------------------------------------

export type SkillChangeSource = "ADMIN_ADJUSTMENT" | "SELF_ADJUSTMENT" | "RATING_RECALCULATION";

/**
 * Records that a player's effective club skill changed. Called after the
 * skill change has been saved — callers guard on "the value actually
 * changed", so same-value retries never reach this upsert. Rating-driven
 * recalculations never name an actor: who rated whom is private (a member
 * only sees their own rating and the aggregate), so the card attributes the
 * change to member ratings as a whole. Admin/self adjustments name the actor
 * — club roles are visible to every member.
 */
export async function upsertSkillChangedActivity(
  db: {
    activityEvent: Prisma.ActivityEventDelegate;
  },
  input: {
    clubId: string;
    membershipId: string;
    memberName: string;
    previousSkill: number | null;
    newSkill: number;
    source: SkillChangeSource;
    /** Actor's display name when the source is an explicit adjustment. */
    actorName: string | null;
  },
): Promise<void> {
  await upsertEvent(db, {
    // Unique per mutation (the "changed" guard upstream makes retries with
    // identical values no-ops), with a timestamp so a later genuine change
    // between the same two levels still records.
    dedupeKey: `skill-change:${input.membershipId}:${input.previousSkill}:${input.newSkill}:${input.source}:${Date.now()}`,
    clubId: input.clubId,
    type: ActivityType.SKILL_CHANGED,
    membershipId: input.membershipId,
    metadata: {
      memberName: input.memberName,
      previousSkill: input.previousSkill,
      newSkill: input.newSkill,
      source: input.source,
      ...(input.actorName ? { actorName: input.actorName } : {}),
    },
  });
}

// ---------------------------------------------------------------------------
// Tournament events
// ---------------------------------------------------------------------------

export async function upsertTournamentStartedActivity(
  db: {
    activityEvent: Prisma.ActivityEventDelegate;
    tournament: Prisma.TournamentDelegate;
  },
  tournamentId: string,
): Promise<void> {
  const tournament = await db.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    include: { _count: { select: { entrants: true } } },
  });
  await upsertEvent(db, {
    dedupeKey: `tournament-started:${tournament.id}`,
    clubId: tournament.clubId,
    type: ActivityType.TOURNAMENT_STARTED,
    tournamentId: tournament.id,
    metadata: {
      title: tournament.title,
      format: tournament.format,
      structure: tournament.structure,
      entrantCount: tournament._count.entrants,
    },
  });
}

export async function upsertKnockoutStartedActivity(
  db: {
    activityEvent: Prisma.ActivityEventDelegate;
    tournament: Prisma.TournamentDelegate;
  },
  tournamentId: string,
  advancedCount: number,
): Promise<void> {
  const tournament = await db.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
  });
  await upsertEvent(db, {
    dedupeKey: `knockout-started:${tournament.id}`,
    clubId: tournament.clubId,
    type: ActivityType.KNOCKOUT_STARTED,
    tournamentId: tournament.id,
    metadata: {
      title: tournament.title,
      advancedCount,
    },
  });
}

/** Champion card for a completed tournament + first-tournament-win milestone. */
export async function upsertTournamentCompletedActivity(
  db: {
    activityEvent: Prisma.ActivityEventDelegate;
    tournament: Prisma.TournamentDelegate;
    match: Prisma.MatchDelegate;
  },
  tournamentId: string,
  finalMatchId: string,
): Promise<void> {
  const tournament = await db.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    include: { _count: { select: { entrants: true, matches: true } } },
  });
  const finalMatch = await db.match.findUniqueOrThrow({
    where: { id: finalMatchId },
    include: {
      winner: {
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
    },
  });
  if (!finalMatch.winnerId || !finalMatch.winner) return;

  const championName = finalMatch.winner.members
    .map((m) => m.membership.user.name)
    .join(" & ");
  const championMembers = finalMatch.winner.members.map((m) => m.membershipId);

  const winsForChampion = await db.match.count({
    where: { winnerId: finalMatch.winnerId },
  });

  await upsertEvent(db, {
    dedupeKey: `tournament-completed:${tournament.id}`,
    clubId: tournament.clubId,
    type: ActivityType.TOURNAMENT_COMPLETED,
    tournamentId: tournament.id,
    metadata: {
      title: tournament.title,
      championName,
      championMembers,
      matchCount: tournament._count.matches,
      wins: winsForChampion,
      entrantCount: tournament._count.entrants,
    },
  });

  // 🎉 First tournament win milestone — the unique dedupeKey makes this a
  // once-per-member event, which is exactly "first" semantics.
  for (const member of finalMatch.winner.members) {
    await upsertEvent(db, {
      dedupeKey: `player-first-tournament-win:${member.membershipId}`,
      clubId: tournament.clubId,
      type: ActivityType.PLAYER_MILESTONE,
      membershipId: member.membershipId,
      metadata: {
        milestone: "FIRST_TOURNAMENT_WIN",
        value: 1,
        memberName: member.membership.user.name,
        tournamentTitle: tournament.title,
      },
    });
  }
}

// ---------------------------------------------------------------------------
// Feed query
// ---------------------------------------------------------------------------

export type ActivityFeedItem = {
  id: string;
  type: string;
  createdAt: Date;
  lastMeaningfulUpdateAt: Date | null;
  freshness: ActivityFreshness;
  match?: {
    id: string;
    stage: string | null;
    round: number;
    entrants: Array<{
      id: string;
      players: Array<{ membershipId: string; name: string; avatarUrl: string | null }>;
    }>;
    winnerId?: string | null;
    scores: Array<{ scoreA: number; scoreB: number }>;
  };
  tournament?: { id: string; title: string; format: string; structure: string };
  badges: Array<{ type: string; label: string }>;
  reactions: Record<ReactionType, number>;
  myReaction: ReactionType | null;
  metadata: Record<string, unknown> | null;
};

export type ActivityPage = {
  items: ActivityFeedItem[];
  nextCursor: string | null;
};

export type ActivitySummary = {
  newCount: number;
  matchResults: number;
  tournamentUpdates: number;
  milestones: number;
  skillChanges: number;
  hasFreshActivity: boolean;
};

function freshActivityWhere(lastSeenAt: Date | null): Prisma.ActivityEventWhereInput {
  if (!lastSeenAt) return {};
  return {
    OR: [
      { createdAt: { gt: lastSeenAt } },
      { lastMeaningfulUpdateAt: { gt: lastSeenAt } },
    ],
  };
}

function freshnessFor(
  event: { createdAt: Date; lastMeaningfulUpdateAt: Date | null },
  lastSeenAt: Date | null,
): ActivityFreshness {
  if (!lastSeenAt || event.createdAt > lastSeenAt) return "NEW";
  if (event.lastMeaningfulUpdateAt && event.lastMeaningfulUpdateAt > lastSeenAt) {
    return "UPDATED";
  }
  return "SEEN";
}

export async function getActivityFeedState(membershipId: string) {
  return prisma.activityFeedState.findUnique({ where: { membershipId } });
}

export async function markClubActivitySeen(membershipId: string) {
  const now = new Date();
  return prisma.activityFeedState.upsert({
    where: { membershipId },
    create: { membershipId, lastSeenAt: now },
    update: { lastSeenAt: now },
  });
}

export async function getClubActivitySummary(
  clubId: string,
  membershipId: string,
): Promise<ActivitySummary> {
  const state = await getActivityFeedState(membershipId);
  const freshEvents = await prisma.activityEvent.findMany({
    where: { clubId, ...freshActivityWhere(state?.lastSeenAt ?? null) },
    select: { type: true },
  });
  const count = (types: ActivityType[]) =>
    freshEvents.filter((event) => types.includes(event.type)).length;

  return {
    newCount: freshEvents.length,
    matchResults: count([ActivityType.MATCH_COMPLETED]),
    tournamentUpdates: count([
      ActivityType.TOURNAMENT_STARTED,
      ActivityType.KNOCKOUT_STARTED,
      ActivityType.TOURNAMENT_COMPLETED,
    ]),
    milestones: count([
      ActivityType.PLAYER_MILESTONE,
      ActivityType.PARTNERSHIP_MILESTONE,
    ]),
    skillChanges: count([ActivityType.SKILL_CHANGED]),
    hasFreshActivity: freshEvents.length > 0,
  };
}

/**
 * Rebuilds all activity events for a club from existing saved data:
 * tournament started/knockout/completed events and match-completed cards
 * (which also recompute milestones). Idempotent via dedupeKeys, so it is
 * safe to run repeatedly — useful when the feed feature is added to a club
 * that already has match history.
 */
export async function rebuildActivityForClub(clubId: string): Promise<{
  matchEvents: number;
  tournamentEvents: number;
}> {
  let matchEvents = 0;
  let tournamentEvents = 0;

  const tournaments = await prisma.tournament.findMany({
    where: { clubId },
    select: {
      id: true,
      status: true,
      structure: true,
      knockoutCutoff: true,
      matches: { select: { id: true, winnerId: true, round: true } },
    },
  });

  for (const tournament of tournaments) {
    if (tournament.status === TournamentStatus.ENROLLING) continue;
    if (tournament.status === TournamentStatus.ACTIVE) {
      await upsertTournamentStartedActivity(prisma, tournament.id);
      tournamentEvents += 1;
    }

    const knockoutMatches = tournament.matches.filter(
      (m) => m.winnerId !== null,
    );
    const decidedMatches = tournament.matches.filter(
      (m) => m.winnerId !== null,
    );
    void knockoutMatches;

    for (const match of decidedMatches) {
      const savedMatch = await prisma.match.findUniqueOrThrow({
        where: { id: match.id },
      });
      await upsertMatchCompletedActivity(prisma, savedMatch);
      matchEvents += 1;
    }

    if (
      tournament.structure === "GROUP_KNOCKOUT" &&
      tournament.knockoutCutoff &&
      decidedMatches.some((m) => m.winnerId !== null)
    ) {
      const knockoutCreated = await prisma.match.findFirst({
        where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
        select: { id: true },
      });
      if (knockoutCreated) {
        await upsertKnockoutStartedActivity(
          prisma,
          tournament.id,
          tournament.knockoutCutoff,
        );
        tournamentEvents += 1;
      }
    }

    if (tournament.status === TournamentStatus.COMPLETED) {
      const deepestRound = Math.max(
        ...tournament.matches.map((m) => m.round),
      );
      const finalMatch = tournament.matches.find(
        (m) =>
          m.round === deepestRound &&
          m.winnerId !== null,
      );
      if (finalMatch) {
        await upsertTournamentCompletedActivity(
          prisma,
          tournament.id,
          finalMatch.id,
        );
        tournamentEvents += 1;
      }
    }
  }

  return { matchEvents, tournamentEvents };
}

export async function getClubActivity(
  clubId: string,
  input: {
    viewerMembershipId: string | null;
    cursor?: string | null;
    limit?: number;
    freshOnly?: boolean;
  },
): Promise<ActivityPage> {
  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  const cursorTime = input.cursor ? new Date(input.cursor.split("~")[0]) : null;
  const cursorId = input.cursor ? input.cursor.split("~")[1] : null;
  const state = input.viewerMembershipId
    ? await getActivityFeedState(input.viewerMembershipId)
    : null;
  const lastSeenAt = state?.lastSeenAt ?? null;

  const events = await prisma.activityEvent.findMany({
    where: {
      clubId,
      ...(input.freshOnly && lastSeenAt
        ? { AND: [freshActivityWhere(lastSeenAt)] }
        : {}),
      ...(cursorTime && cursorId
        ? {
            OR: [
              { createdAt: { lt: cursorTime } },
              { createdAt: cursorTime, id: { lt: cursorId } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    include: { reactions: true },
  });

  const hasMore = events.length > limit;
  const page = events.slice(0, limit);
  const last = page[page.length - 1] ?? null;

  const matches = await prisma.match.findMany({
    where: { id: { in: page.filter((e) => e.matchId).map((e) => e.matchId!) } },
    include: {
      entrantA: {
        include: {
          members: { include: { membership: { include: { user: true } } } },
        },
      },
      entrantB: {
        include: {
          members: { include: { membership: { include: { user: true } } } },
        },
      },
      games: { orderBy: { gameNumber: "asc" } },
      lineups: {
        include: { membership: { include: { user: true } } },
      },
    },
  });
  const matchById = new Map(matches.map((m) => [m.id, m]));

  const tournaments = await prisma.tournament.findMany({
    where: { id: { in: page.filter((e) => e.tournamentId).map((e) => e.tournamentId!) } },
    select: { id: true, title: true, format: true, structure: true },
  });
  const tournamentById = new Map(tournaments.map((t) => [t.id, t]));

  const items: ActivityFeedItem[] = page.map((event) => {
    const reactions: Record<ReactionType, number> = {
      FIRE: 0,
      CLAP: 0,
      WOW: 0,
      STRONG: 0,
      HEART: 0,
    };
    for (const reaction of event.reactions) {
      reactions[reaction.type] += 1;
    }
    const myReaction =
      event.reactions.find((r) => r.membershipId === input.viewerMembershipId)
        ?.type ?? null;

    let match: ActivityFeedItem["match"];
    if (event.matchId && matchById.has(event.matchId)) {
      const m = matchById.get(event.matchId)!;
      match = {
        id: m.id,
        stage: m.stage,
        round: m.round,
        entrants: [
          {
            id: m.entrantAId,
            players: feedPlayers(m, m.entrantAId, m.entrantA.members),
          },
          ...(m.entrantB
            ? [
                {
                  id: m.entrantBId!,
                  players: feedPlayers(m, m.entrantBId!, m.entrantB.members),
                },
              ]
            : []),
        ],
        winnerId: m.winnerId,
        scores:
          m.games.length > 0
            ? m.games.map((g) => ({ scoreA: g.scoreA, scoreB: g.scoreB }))
            : m.scoreA !== null && m.scoreB !== null
              ? [{ scoreA: m.scoreA, scoreB: m.scoreB }]
              : [],
      };
    }

    const tournamentRow = event.tournamentId
      ? tournamentById.get(event.tournamentId)
      : undefined;

    const metadata = (event.metadata ?? null) as Record<string, unknown> | null;

    return {
      id: event.id,
      type: event.type,
      createdAt: event.createdAt,
      lastMeaningfulUpdateAt: event.lastMeaningfulUpdateAt,
      freshness: freshnessFor(event, lastSeenAt),
      match,
      tournament: tournamentRow
        ? {
            id: tournamentRow.id,
            title: tournamentRow.title,
            format: tournamentRow.format,
            structure: tournamentRow.structure,
          }
        : undefined,
      badges: Array.isArray(metadata?.badges)
        ? (metadata!.badges as Array<{ type: string; label: string }>)
        : [],
      reactions,
      myReaction,
      metadata,
    };
  });

  return {
    items,
    nextCursor:
      hasMore && last
        ? `${last.createdAt.toISOString()}~${last.id}`
        : null,
  };
}

// ---------------------------------------------------------------------------
// Reactions
// ---------------------------------------------------------------------------

export class ActivityNotFoundError extends Error {
  constructor(activityId: string) {
    super(`No activity event found with id: ${activityId}`);
    this.name = "ActivityNotFoundError";
  }
}

/** Sets, changes, or removes the viewer's single reaction on an activity. */
export async function toggleActivityReaction(input: {
  activityId: string;
  membershipId: string;
  type: ReactionType;
}): Promise<{ myReaction: ReactionType | null }> {
  const activity = await prisma.activityEvent.findUnique({
    where: { id: input.activityId },
  });
  if (!activity) {
    throw new ActivityNotFoundError(input.activityId);
  }

  const existing = await prisma.activityReaction.findUnique({
    where: { activityId_membershipId: { activityId: input.activityId, membershipId: input.membershipId } },
  });

  if (existing && existing.type === input.type) {
    // Tapping the same reaction again removes it.
    await prisma.activityReaction.delete({ where: { id: existing.id } });
    return { myReaction: null };
  }

  if (existing) {
    await prisma.activityReaction.update({
      where: { id: existing.id },
      data: { type: input.type },
    });
  } else {
    await prisma.activityReaction.create({
      data: {
        activityId: input.activityId,
        membershipId: input.membershipId,
        type: input.type,
      },
    });
  }
  return { myReaction: input.type };
}

export async function removeActivityReaction(input: {
  activityId: string;
  membershipId: string;
}): Promise<{ myReaction: null }> {
  await prisma.activityReaction.deleteMany({
    where: {
      activityId: input.activityId,
      membershipId: input.membershipId,
    },
  });
  return { myReaction: null };
}

export async function getViewerMembershipId(
  userId: string,
  clubId: string,
): Promise<string | null> {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
  });
  if (!membership || membership.status === "REMOVED") return null;
  return membership.id;
}
