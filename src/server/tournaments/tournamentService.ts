import { prisma } from "@/lib/prisma";
import {
  MembershipRole,
  MembershipStatus,
  TournamentFormat,
  TournamentStatus,
  TournamentStructure,
  MatchStage,
} from "@/generated/prisma/enums";
import {
  buildEntrants,
  buildEntrantsFromGroups,
  InvalidGroupingError,
  seedBracket,
  type MemberForPairing,
} from "./pairingEngine";
import {
  chooseReserve,
  defaultPairingSeed,
  findBestPairings,
  findBestTrioPairings,
  hashSeed,
  pairingCost,
  pairingKey,
  pickReshuffleCandidate,
} from "./balancedPairing";
import { DEFAULT_PAIRING_CONFIG, resolvePairingConfig } from "./pairingConfig";
import { assignTrioLineups } from "./trioLineup";
import { loadPairingData, type PairingData } from "./pairingData";
import { summarizeBalance, teamStrength, trioStrength } from "@/lib/pairingBalance";
import { generateRoundRobinSchedule } from "./roundRobinSchedule";
import { upsertTournamentStartedActivity } from "@/server/activity/activityService";

import {
  getMaximumEntrants,
  getRequiredMembersForCutoff,
} from "@/lib/tournamentCapacity";
import {
  notifyMembersOfTournamentStartDate,
} from "@/server/tournaments/tournamentNotifications";
import { notifyInBackground } from "@/server/email/emailService";
import {
  scheduleDraftDrawNotice,
  scheduleTournamentStartedNotice,
} from "./matchNotifications";
import { serializeDraftDraw } from "@/lib/draftDraw";

const MIN_ACTIVE_MEMBERS = 4;

export class NotEnoughActiveMembersError extends Error {
  constructor(clubId: string, activeCount: number) {
    super(
      `Club ${clubId} has ${activeCount} active member(s); at least ${MIN_ACTIVE_MEMBERS} are required to open a tournament for enrollment`,
    );
    this.name = "NotEnoughActiveMembersError";
  }
}

export class NotEnoughEnrolledError extends Error {
  constructor(tournamentId: string, enrolledCount: number) {
    super(
      `Tournament ${tournamentId} has ${enrolledCount} enrolled member(s); at least ${MIN_ACTIVE_MEMBERS} are required to finalize`,
    );
    this.name = "NotEnoughEnrolledError";
  }
}

export class InvalidKnockoutCutoffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidKnockoutCutoffError";
  }
}

export class InvalidMatchFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMatchFormatError";
  }
}

export class KnockoutCutoffTooLargeError extends Error {
  constructor(tournamentId: string, cutoff: number, entrantCount: number) {
    super(
      `Tournament ${tournamentId}'s knockout cutoff (${cutoff}) exceeds the ${entrantCount} entrant(s) finalizing would produce. Enroll more members or create a tournament with a smaller cutoff.`,
    );
    this.name = "KnockoutCutoffTooLargeError";
  }
}

export class OddPlayerStrategyRequiredError extends Error {
  constructor(public readonly playerCount: number) {
    super(
      `Odd number of players (${playerCount}). Choose how to handle the extra player.`,
    );
    this.name = "OddPlayerStrategyRequiredError";
  }
}

export class WaitingForEvenPlayersError extends Error {
  constructor(public readonly playerCount: number) {
    super(
      `Odd number of players (${playerCount}) and the strategy is "Wait / add a player" — enroll or remove a member to make the count even.`,
    );
    this.name = "WaitingForEvenPlayersError";
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super("Only a club admin can do this");
    this.name = "ForbiddenError";
  }
}

export class TournamentNotFoundError extends Error {
  constructor(tournamentId: string) {
    super(`No tournament found with id: ${tournamentId}`);
    this.name = "TournamentNotFoundError";
  }
}

export class NotEnrollingError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} isn't open for enrollment`);
    this.name = "NotEnrollingError";
  }
}

export class NotAdminError extends Error {
  constructor() {
    super("Only a club admin can manage a tournament");
    this.name = "NotAdminError";
  }
}

export class TournamentNotPausableError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} can't be paused in its current state`);
    this.name = "TournamentNotPausableError";
  }
}

export class AlreadyFinishedError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} is already finished and can't be cancelled`);
    this.name = "AlreadyFinishedError";
  }
}

export class TournamentArchivedError extends Error {
  constructor(tournamentId: string) {
    super(`Tournament ${tournamentId} is archived and can't be edited`);
    this.name = "TournamentArchivedError";
  }
}

export async function requireAdminMembership(clubId: string, userId: string) {
  const membership = await prisma.membership.findUnique({
    where: { userId_clubId: { userId, clubId } },
  });
  if (
    membership?.role !== MembershipRole.ADMIN ||
    membership.status !== MembershipStatus.ACTIVE
  ) {
    throw new ForbiddenError();
  }
  return membership;
}

/**
 * Creates matches for a round, sequentially so their `id` order matches
 * bracket order. A pair with no opponent (bye) is auto-decided immediately.
 * `stage` is only meaningful for GROUP_KNOCKOUT tournaments (GROUP for
 * round-robin matches, KNOCKOUT for bracket matches) — single-elimination
 * call sites omit it and leave Match.stage null, as before.
 */
export async function createRoundMatches(
  db: Pick<typeof prisma, "match" | "entrant" | "matchLineup" | "tournament">,
  tournamentId: string,
  round: number,
  pairs: Array<[string, string | null]>,
  stage?: MatchStage,
) {
  const created: { id: string; entrantAId: string; entrantBId: string | null }[] = [];
  for (const [entrantAId, entrantBId] of pairs) {
    const match = await db.match.create({
      data: {
        tournamentId,
        round,
        stage,
        entrantAId,
        entrantBId,
        winnerId: entrantBId === null ? entrantAId : null,
      },
    });
    created.push({ id: match.id, entrantAId, entrantBId });
  }
  // A rotating trio fields only two members per match; pick them as the
  // matches are scheduled so each member sits out about a third of them.
  await assignTrioLineups(db, tournamentId, created);
  return created.map((match) => match.id);
}

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function ensureKnockoutCutoffFits(
  tournamentId: string,
  structure: TournamentStructure,
  cutoff: number | null,
  entrantCount: number,
) {
  if (
    structure === TournamentStructure.GROUP_KNOCKOUT &&
    cutoff !== null &&
    cutoff > entrantCount
  ) {
    throw new KnockoutCutoffTooLargeError(
      tournamentId,
      cutoff,
      entrantCount,
    );
  }
}

/**
 * Generates the editable title shown when a tournament is created.
 */
export function getDefaultTournamentTitle(date = new Date()): string {
  return `${new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(date)} Tournament`;
}

/**
 * Validates tournament settings against the club's current active-member
 * count. Shared by createTournament and updateTournamentSettings so both
 * enforce the same cutoff rules.
 */
async function validateTournamentSettings(input: {
  clubId: string;
  format: TournamentFormat;
  teamSize?: number | null;
  structure?: TournamentStructure;
  knockoutCutoff?: number | null;
  bestOf3?: boolean;
  knockoutBestOf3?: boolean;
}) {
  const structure = input.structure ?? TournamentStructure.SINGLE_ELIMINATION;
  const knockoutCutoff = input.knockoutCutoff ?? undefined;
  if (structure === TournamentStructure.GROUP_KNOCKOUT) {
    if (!knockoutCutoff || knockoutCutoff < 2 || !isPowerOfTwo(knockoutCutoff)) {
      throw new InvalidKnockoutCutoffError(
        "knockoutCutoff is required for GROUP_KNOCKOUT and must be a power of 2, at least 2",
      );
    }
  } else {
    if (knockoutCutoff !== undefined) {
      throw new InvalidKnockoutCutoffError(
        "knockoutCutoff is only valid for GROUP_KNOCKOUT tournaments",
      );
    }
    if (input.bestOf3 !== undefined) {
      throw new InvalidMatchFormatError(
        "bestOf3 is only valid for GROUP_KNOCKOUT tournaments",
      );
    }
    if (input.knockoutBestOf3 !== undefined) {
      throw new InvalidMatchFormatError(
        "knockoutBestOf3 is only valid for GROUP_KNOCKOUT tournaments",
      );
    }
  }

  const activeCount = await prisma.membership.count({
    where: { clubId: input.clubId, status: MembershipStatus.ACTIVE },
  });
  if (activeCount < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughActiveMembersError(input.clubId, activeCount);
  }

  if (structure === TournamentStructure.GROUP_KNOCKOUT) {
    const maxEntrants = getMaximumEntrants(
      activeCount,
      input.format,
      input.teamSize,
    );
    if (knockoutCutoff! > maxEntrants) {
      throw new InvalidKnockoutCutoffError(
        `A knockout cutoff of ${knockoutCutoff} requires at least ${getRequiredMembersForCutoff(knockoutCutoff!, input.format, input.teamSize)} active members for ${input.format.toLowerCase()}, but this club has ${activeCount}. Choose a smaller cutoff.`,
      );
    }
  }

  return { structure, knockoutCutoff: knockoutCutoff ?? null };
}

/**
 * Creates an ENROLLING tournament shell — no entrants or matches yet.
 * Active members self-enroll (or an admin enrolls them) afterward, and an
 * admin finalizes when ready via finalizeTournament.
 */
export async function createTournament(input: {
  clubId: string;
  requestedByUserId: string;
  title?: string;
  format: TournamentFormat;
  teamSize?: number;
  structure?: TournamentStructure;
  knockoutCutoff?: number;
  bestOf3?: boolean;
  /** Best of 3 for the knockout stage, final included. Omit to follow bestOf3. */
  knockoutBestOf3?: boolean;
}) {
  await requireAdminMembership(input.clubId, input.requestedByUserId);

  const { structure } = await validateTournamentSettings(input);

  return prisma.tournament.create({
    data: {
      clubId: input.clubId,
      title: input.title?.trim() || getDefaultTournamentTitle(),
      format: input.format,
      teamSize: input.teamSize,
      status: TournamentStatus.ENROLLING,
      structure,
      knockoutCutoff: input.knockoutCutoff,
      bestOf3:
        structure === TournamentStructure.GROUP_KNOCKOUT &&
        input.bestOf3 === true,
      knockoutBestOf3:
        structure === TournamentStructure.GROUP_KNOCKOUT
          ? (input.knockoutBestOf3 ?? null)
          : null,
    },
  });
}

/**
 * Replaces the settings of a tournament that is still ENROLLING (no entrants
 * or matches exist yet, so nothing downstream depends on them). Admin only.
 * Enrollments are untouched; cutoff vs. enrolled count is still re-checked
 * at finalization.
 */
export async function updateTournamentSettings(input: {
  tournamentId: string;
  requestedByUserId: string;
  title?: string;
  format: TournamentFormat;
  teamSize?: number;
  structure?: TournamentStructure;
  knockoutCutoff?: number;
  bestOf3?: boolean;
  knockoutBestOf3?: boolean;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }

  const { structure, knockoutCutoff } = await validateTournamentSettings({
    clubId: tournament.clubId,
    ...input,
  });

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: {
      title: input.title?.trim() || tournament.title,
      format: input.format,
      teamSize: input.format === TournamentFormat.TEAM ? input.teamSize : null,
      structure,
      knockoutCutoff,
      bestOf3:
        structure === TournamentStructure.GROUP_KNOCKOUT &&
        input.bestOf3 === true,
      knockoutBestOf3:
        structure === TournamentStructure.GROUP_KNOCKOUT
          ? (input.knockoutBestOf3 ?? null)
          : null,
      // A published draft was built for the old format/team size. The publish
      // time is kept so the admin is told it was withdrawn.
      draftDraw: null,
    },
  });
}

export class InvalidTournamentTitleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidTournamentTitleError";
  }
}

export const MAX_TOURNAMENT_TITLE_LENGTH = 100;

/** Tidies a title; rejects empty, over-long and control/invisible characters. */
export function normalizeTournamentTitle(raw: string): string {
  const title = raw.replace(/\s+/g, " ").trim();
  if (title === "") {
    throw new InvalidTournamentTitleError("The tournament needs a name");
  }
  if ([...title].length > MAX_TOURNAMENT_TITLE_LENGTH) {
    throw new InvalidTournamentTitleError(
      `Tournament names can be at most ${MAX_TOURNAMENT_TITLE_LENGTH} characters`,
    );
  }
  if (/[\p{Cc}\p{Cf}]/u.test(title)) {
    throw new InvalidTournamentTitleError(
      "Tournament names can't contain control or invisible characters",
    );
  }
  return title;
}

/**
 * Renames a tournament. Unlike the other settings (format, structure, cutoff)
 * the name is cosmetic, so a club admin can change it at any stage, including
 * while the tournament is live or after it has finished.
 */
export async function renameTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
  title: string;
}) {
  const title = normalizeTournamentTitle(input.title);
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { title },
  });
}

export class KnockoutFormatLockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KnockoutFormatLockedError";
  }
}

/**
 * Switches the knockout stage (final included) between best of 3 and a single
 * game, at any point until a knockout game has been scored. Unlike
 * updateTournamentSettings it works while the tournament is running, and it
 * leaves the group stage and the draw alone. Admin only.
 */
export async function setKnockoutBestOf3(input: {
  tournamentId: string;
  requestedByUserId: string;
  knockoutBestOf3: boolean;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.structure !== TournamentStructure.GROUP_KNOCKOUT) {
    throw new InvalidMatchFormatError(
      "The knockout format only applies to GROUP_KNOCKOUT tournaments",
    );
  }
  if (
    tournament.status === TournamentStatus.COMPLETED ||
    tournament.status === TournamentStatus.CANCELLED
  ) {
    throw new KnockoutFormatLockedError(
      "This tournament is over, so its match format can't change",
    );
  }
  const scored = await prisma.game.count({
    where: { match: { tournamentId: input.tournamentId, stage: MatchStage.KNOCKOUT } },
  });
  if (scored > 0) {
    throw new KnockoutFormatLockedError(
      "A knockout game has already been scored, so the knockout format can't change",
    );
  }
  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { knockoutBestOf3: input.knockoutBestOf3 },
  });
}

export async function loadEnrolledMembers(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(tournamentId);
  }

  const enrollments = await prisma.enrollment.findMany({
    where: { tournamentId },
    include: { membership: { include: { user: true } } },
  });

  return {
    tournament,
    enrollments,
    members: enrollments.map((e) => ({
      membershipId: e.membershipId,
      skillLevel: e.membership.skillLevel!,
    })),
  };
}

type PairingMember = MemberForPairing & { id: string };

type RosterPlan = {
  /** Members that will be paired (everyone, minus the reserve if any). */
  members: PairingMember[];
  reserveId: string | null;
  /** Rotating trio: one team of three, built from the full odd roster. */
  trio: boolean;
  data: PairingData;
};

function toPairingMember(
  data: PairingData,
  membershipId: string,
): PairingMember {
  const player = data.players.get(membershipId)!;
  return {
    id: membershipId,
    membershipId,
    skillLevel: player.skillLevel,
    skill: player.skill,
    confidence: player.confidence,
  };
}

/**
 * Decides who is paired. An odd roster for DOUBLES needs an admin-chosen
 * strategy first: WAIT blocks pairing, RESERVE sits one player out (the one
 * with the fewest past assignments, unless the admin's `groups` already
 * leave a specific player out).
 */
export async function resolveRoster(
  tournament: {
    id: string;
    clubId: string;
    format: TournamentFormat;
    oddPlayerStrategy: string | null;
  },
  enrolledIds: string[],
  groups?: string[][],
): Promise<RosterPlan> {
  const data = await loadPairingData({
    tournamentId: tournament.id,
    clubId: tournament.clubId,
    enrolledMembershipIds: enrolledIds,
  });
  const all = enrolledIds.map((id) => toPairingMember(data, id));

  const isOdd =
    tournament.format === TournamentFormat.DOUBLES && all.length % 2 === 1;
  if (!isOdd) {
    return { members: all, reserveId: null, trio: false, data };
  }
  if (!tournament.oddPlayerStrategy) {
    throw new OddPlayerStrategyRequiredError(all.length);
  }
  if (tournament.oddPlayerStrategy === "WAIT") {
    throw new WaitingForEvenPlayersError(all.length);
  }
  if (tournament.oddPlayerStrategy === "TRIO") {
    if (all.length < 5) {
      throw new InvalidGroupingError(
        "A rotating trio needs at least 5 players",
      );
    }
    return { members: all, reserveId: null, trio: true, data };
  }

  let reserveId: string;
  if (groups) {
    const grouped = new Set(groups.flat());
    const leftover = enrolledIds.filter((id) => !grouped.has(id));
    if (leftover.length !== 1) {
      throw new InvalidGroupingError(
        `With an odd roster exactly one enrolled member must be left out as the reserve, but ${leftover.length} are`,
      );
    }
    reserveId = leftover[0];
  } else {
    reserveId = chooseReserve({
      players: all.map((m) => data.players.get(m.id)!),
      reserveCounts: data.reserveCounts,
      seed: hashSeed(`${tournament.id}:reserve:${[...enrolledIds].sort().join(",")}`),
    }).id;
  }
  return {
    members: all.filter((m) => m.id !== reserveId),
    reserveId,
    trio: false,
    data,
  };
}

type PairingView = {
  groups: {
    avgSkill: number;
    members: { membershipId: string; name: string; skill: number }[];
  }[];
  reserve: { membershipId: string; name: string } | null;
  balance: { spread: number; label: "Good" | "OK" | "Poor" };
  oddPlayerStrategy: string | null;
  /** Echo these back to Reshuffle so the candidate pool can be rebuilt. */
  seed: number;
  refill: number;
  shownKeys: string[];
  message?: string;
};

function buildPairingView(input: {
  tournament: { oddPlayerStrategy: string | null };
  teams: string[][];
  plan: RosterPlan;
  names: Map<string, string>;
  seed: number;
  refill: number;
  shownKeys: string[];
  message?: string;
}): PairingView {
  const { plan } = input;
  const levelOf = (id: string) => plan.data.players.get(id)!.skillLevel;
  const skillOf = (id: string) => plan.data.players.get(id)!.skill;
  const weightMin = DEFAULT_PAIRING_CONFIG.STRENGTH_WEIGHT_MIN;
  const strengths = input.teams.map((team) =>
    plan.trio && team.length === 3
      ? trioStrength(team.map(skillOf), weightMin)
      : teamStrength(team.map(skillOf), weightMin),
  );
  return {
    groups: input.teams.map((team) => ({
      avgSkill: team.reduce((total, id) => total + levelOf(id), 0) / team.length,
      members: team.map((id) => ({
        membershipId: id,
        name: input.names.get(id)!,
        skill: skillOf(id),
      })),
    })),
    reserve: plan.reserveId
      ? { membershipId: plan.reserveId, name: input.names.get(plan.reserveId)! }
      : null,
    balance: summarizeBalance(strengths, {
      goodMax: DEFAULT_PAIRING_CONFIG.BALANCE_GOOD_MAX,
      okMax: DEFAULT_PAIRING_CONFIG.BALANCE_OK_MAX,
    }),
    oddPlayerStrategy: input.tournament.oddPlayerStrategy,
    seed: input.seed,
    refill: input.refill,
    shownKeys: input.shownKeys,
    message: input.message,
  };
}

/**
 * Read-only preview of how the currently enrolled roster would be paired
 * into entrants if finalized right now (balanced by skill), for the admin's
 * finalize/reshuffle screen. Nothing is written: ratings and partner history
 * are untouched until the pairing is confirmed.
 */
export async function previewPairing(input: {
  tournamentId: string;
  requestedByUserId: string;
  seed?: number;
}): Promise<PairingView> {
  const { tournament, enrollments, members } = await loadEnrolledMembers(
    input.tournamentId,
  );
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  if (members.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughEnrolledError(input.tournamentId, members.length);
  }

  const plan = await resolveRoster(
    tournament,
    enrollments.map((e) => e.membershipId),
  );
  const seed = input.seed ?? defaultPairingSeed(plan.members.map((m) => m.id));
  const drafts = buildEntrants(
    plan.members,
    tournament.format,
    tournament.teamSize ?? undefined,
    { history: plan.data.history, seed, trio: plan.trio },
  );
  ensureKnockoutCutoffFits(
    input.tournamentId,
    tournament.structure,
    tournament.knockoutCutoff,
    drafts.length,
  );

  return buildPairingView({
    tournament,
    teams: drafts.map((d) => d.memberIds),
    plan,
    names: new Map(enrollments.map((e) => [e.membershipId, e.membership.user.name])),
    seed,
    refill: 0,
    shownKeys: [pairingKey(drafts.map((d) => d.memberIds))],
  });
}

/** The pairing groups only; kept for callers that don't need the extras. */
export async function previewFinalizePairing(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  return (await previewPairing(input)).groups;
}

/**
 * Admin-only. Records how an odd roster is handled. Cleared automatically
 * whenever someone enrolls or unenrolls, so the admin is asked again.
 */
export async function setOddPlayerStrategy(input: {
  tournamentId: string;
  requestedByUserId: string;
  strategy: "TRIO" | "RESERVE" | "WAIT";
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) throw new TournamentNotFoundError(input.tournamentId);
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  return prisma.tournament.update({
    where: { id: input.tournamentId },
    // A published draft assumed the previous odd-player choice. The publish
    // time is kept so the admin is told it was withdrawn.
    data: { oddPlayerStrategy: input.strategy, draftDraw: null },
  });
}

/**
 * Admin publishes the pairing currently on their finalize screen as a draft
 * members can see (names only) on the tournament page. Validated exactly like
 * finalize, so a draft can only describe a pairing that could be confirmed.
 * Republishing replaces the previous draft; members are emailed only the
 * first time a draft is ever published for the tournament.
 */
export async function publishDraftDraw(input: {
  tournamentId: string;
  requestedByUserId: string;
  groups: string[][];
}) {
  const { tournament, enrollments, members } = await loadEnrolledMembers(
    input.tournamentId,
  );
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  if (members.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughEnrolledError(input.tournamentId, members.length);
  }

  const plan = await resolveRoster(
    tournament,
    enrollments.map((e) => e.membershipId),
    input.groups,
  );
  // Throws if the grouping isn't a valid partition of the roster.
  const drafts = buildEntrantsFromGroups(
    input.groups,
    plan.members,
    tournament.format,
    tournament.teamSize ?? undefined,
    { allowTrio: plan.trio },
  );

  const updated = await prisma.tournament.update({
    where: { id: input.tournamentId },
    data: {
      draftDraw: serializeDraftDraw({
        groups: drafts.map((draft) => draft.memberIds),
        reserveMembershipId: plan.reserveId,
        oddPlayerStrategy: tournament.oddPlayerStrategy,
      }),
      draftDrawPublishedAt: new Date(),
    },
  });

  if (!tournament.draftDrawNotifiedAt) {
    const scheduled = await scheduleDraftDrawNotice(input.tournamentId);
    if (scheduled) {
      await prisma.tournament.update({
        where: { id: input.tournamentId },
        data: { draftDrawNotifiedAt: new Date() },
      });
    }
  }

  return updated;
}

/** Admin withdraws the draft draw members could see. */
export async function unpublishDraftDraw(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) throw new TournamentNotFoundError(input.tournamentId);
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { draftDraw: null, draftDrawPublishedAt: null },
  });
}

const RESHUFFLE_SAMPLES = 1500;
const RESHUFFLE_TRIO_SAMPLES = 100;

/**
 * Admin Reshuffle: returns another pairing that is nearly as balanced as the
 * best one, preferring the candidate that shares the fewest pairs with the
 * current pairing. Stateless — the client echoes back `seed`, `refill` and
 * `shownKeys` so the candidate pool can be rebuilt deterministically. Writes
 * only an audit-log row; ratings and partner history are never changed.
 */
export async function reshufflePairing(input: {
  tournamentId: string;
  requestedByUserId: string;
  /** The pairing currently on screen (covers everyone but the reserve). */
  groups: string[][];
  /** Teams the admin has locked; kept together in every candidate. */
  lockedPairs?: string[][];
  seed: number;
  refill?: number;
  shownKeys?: string[];
  allowLessBalanced?: boolean;
}): Promise<PairingView> {
  const { tournament, enrollments, members } = await loadEnrolledMembers(
    input.tournamentId,
  );
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  if (members.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughEnrolledError(input.tournamentId, members.length);
  }

  const plan = await resolveRoster(
    tournament,
    enrollments.map((e) => e.membershipId),
    input.groups,
  );
  const teamSize =
    tournament.format === TournamentFormat.DOUBLES
      ? 2
      : tournament.format === TournamentFormat.TEAM
        ? tournament.teamSize ?? 0
        : 1;
  // Validates that `groups` is a clean partition of the paired members.
  buildEntrantsFromGroups(
    input.groups,
    plan.members,
    tournament.format,
    tournament.teamSize ?? undefined,
    { allowTrio: plan.trio },
  );

  const names = new Map(
    enrollments.map((e) => [e.membershipId, e.membership.user.name]),
  );
  const refill = input.refill ?? 0;
  const shown = new Set(input.shownKeys ?? []);
  const currentKey = pairingKey(input.groups);
  shown.add(currentKey);
  const unchanged = (message: string) =>
    buildPairingView({
      tournament,
      teams: input.groups,
      plan,
      names,
      seed: input.seed,
      refill,
      shownKeys: [...shown],
      message,
    });

  if (teamSize < 2) {
    return unchanged("No other equally balanced pairing available.");
  }

  const config = resolvePairingConfig();
  const players = plan.members.map((m) => plan.data.players.get(m.id)!);
  const ctx = {
    byId: new Map(players.map((p) => [p.id, p])),
    history: plan.data.history,
    config,
    trioPairMean: plan.trio,
  };
  const costBefore = pairingCost(input.groups, ctx);

  // Use the current pool; if it has nothing new, rebuild once with a fresh
  // seed and more restarts before giving up.
  for (let attempt = 0; attempt < 2; attempt++) {
    const poolRefill = refill + attempt;
    const poolSeed = (input.seed + poolRefill * 7919) >>> 0;
    const search = {
      players,
      history: plan.data.history,
      lockedTeams: input.lockedPairs,
      seed: poolSeed,
      restarts: config.RESTARTS * (1 + poolRefill),
      // "Allow less balanced" has to widen the pool itself: the candidate
      // filter alone can only choose among pairings the search recorded.
      toleranceMultiplier: input.allowLessBalanced
        ? config.LESS_BALANCED_MULTIPLIER
        : 1,
      // On tight-skill rosters hundreds of thousands of pairings are about as
      // good, but local search only finds a few near-identical ones; sampling
      // gives Reshuffle genuinely different options. Trio search repeats this
      // per leave-out candidate, so it samples less.
      sampleCount: plan.trio ? RESHUFFLE_TRIO_SAMPLES : RESHUFFLE_SAMPLES,
    };
    const { pool } = plan.trio
      ? findBestTrioPairings(search)
      : findBestPairings({ ...search, teamSize });
    const candidate = pickReshuffleCandidate({
      pool,
      current: input.groups,
      shownKeys: shown,
      allowLessBalanced: input.allowLessBalanced,
    });
    if (!candidate) continue;

    await prisma.pairingReshuffleLog.create({
      data: {
        tournamentId: tournament.id,
        adminUserId: input.requestedByUserId,
        // poolSeed is an unsigned 32-bit number but the column is a signed
        // 32-bit integer, so store the same bits as a signed value
        // (`seed >>> 0` recovers the original). Seeds above 2^31 otherwise
        // fail the insert on Postgres.
        seed: poolSeed | 0,
        costBefore,
        costAfter: candidate.cost,
      },
    });
    shown.add(candidate.key);
    return buildPairingView({
      tournament,
      teams: candidate.teams,
      plan,
      names,
      seed: input.seed,
      refill: poolRefill,
      shownKeys: [...shown],
    });
  }

  return unchanged(
    input.allowLessBalanced
      ? "No other pairing is available, even allowing a less balanced one. Try moving players between teams by hand."
      : "No other equally balanced pairing available. Tick “Allow less balanced” to see looser options.",
  );
}

/**
 * Finalizes an ENROLLING tournament: pairs the enrolled roster into
 * entrants (balanced pairing, or the admin's reshuffled `groups`) and
 * generates round 1, moving the tournament to ACTIVE. This is the
 * confirmation step: entrants (the partner history) and any reserve
 * assignment are only recorded here.
 */
export async function finalizeTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
  groups?: string[][];
}) {
  const { tournament, enrollments, members } = await loadEnrolledMembers(
    input.tournamentId,
  );
  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (tournament.status !== TournamentStatus.ENROLLING) {
    throw new NotEnrollingError(input.tournamentId);
  }
  if (members.length < MIN_ACTIVE_MEMBERS) {
    throw new NotEnoughEnrolledError(input.tournamentId, members.length);
  }

  const teamSize = tournament.teamSize ?? undefined;
  const plan = await resolveRoster(
    tournament,
    enrollments.map((e) => e.membershipId),
    input.groups,
  );
  const entrantDrafts = input.groups
    ? buildEntrantsFromGroups(
        input.groups,
        plan.members,
        tournament.format,
        teamSize,
        { allowTrio: plan.trio },
      )
    : buildEntrants(plan.members, tournament.format, teamSize, {
        history: plan.data.history,
        trio: plan.trio,
      });

  ensureKnockoutCutoffFits(
    input.tournamentId,
    tournament.structure,
    tournament.knockoutCutoff,
    entrantDrafts.length,
  );

  const tournamentId = await prisma.$transaction(
    async (tx) => {
      await tx.tournament.update({
        where: { id: input.tournamentId },
        data: {
          status: TournamentStatus.ACTIVE,
          reserveMembershipId: plan.reserveId,
          // The real draw replaces any draft shown to members.
          draftDraw: null,
          draftDrawPublishedAt: null,
        },
      });
      await upsertTournamentStartedActivity(tx, input.tournamentId);

      const entrants = await Promise.all(
        entrantDrafts.map((draft) =>
          tx.entrant.create({
            data: {
              tournamentId: input.tournamentId,
              avgSkill: draft.avgSkill,
              members: {
                create: draft.memberIds.map((membershipId) => ({
                  membershipId,
                })),
              },
            },
          }),
        ),
      );

      if (tournament.structure === TournamentStructure.GROUP_KNOCKOUT) {
        const schedule = generateRoundRobinSchedule(entrants.map((e) => e.id));
        for (const round of schedule) {
          const realPairs: Array<[string, string | null]> = round.pairings
            .filter((p) => p.entrantBId !== null)
            .map((p) => [p.entrantAId, p.entrantBId]);
          if (realPairs.length > 0) {
            await createRoundMatches(
              tx,
              input.tournamentId,
              round.round,
              realPairs,
              MatchStage.GROUP,
            );
          }
        }
      } else {
        const pairs = seedBracket(
          entrants.map((e) => ({ id: e.id, avgSkill: e.avgSkill })),
        );
        await createRoundMatches(tx, input.tournamentId, 1, pairs);
      }

      return input.tournamentId;
    },
    // Default interactive-transaction timeout (5s) is too tight once this
    // runs against a real network Postgres instead of local SQLite. A
    // GROUP_KNOCKOUT finalize can create many more matches than a
    // single-elimination round 1 (up to n(n-1)/2 across the whole
    // round-robin schedule), so this needs more headroom than 20s gave
    // single-elimination.
    { timeout: 60000 },
  );

  // The draw is committed: tell every enrolled player their matches.
  await scheduleTournamentStartedNotice(tournamentId);

  return prisma.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    include: {
      entrants: { include: { members: true } },
      matches: { orderBy: [{ round: "asc" }, { id: "asc" }] },
    },
  });
}

const TOURNAMENT_LIST_STATUS_PRIORITY: Record<TournamentStatus, number> = {
  [TournamentStatus.ACTIVE]: 0,
  [TournamentStatus.ENROLLING]: 1,
  [TournamentStatus.PAUSED]: 2,
  [TournamentStatus.COMPLETED]: 3,
  [TournamentStatus.CANCELLED]: 4,
};

export async function listTournamentsForClub(clubId: string) {
  const tournaments = await prisma.tournament.findMany({
    where: { clubId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: { _count: { select: { entrants: true } } },
  });

  // Array.prototype.sort is stable, so ties keep the most-recent-first
  // order from the query above.
  return tournaments.sort(
    (a, b) =>
      TOURNAMENT_LIST_STATUS_PRIORITY[a.status] -
      TOURNAMENT_LIST_STATUS_PRIORITY[b.status],
  );
}

export async function getTournamentById(tournamentId: string) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: tournamentId },
    include: {
      sessions: { orderBy: [{ date: "asc" }, { startTime: "asc" }] },
      entrants: {
        // Stable order: entrant colors/numbers are assigned by list position.
        orderBy: { id: "asc" },
        include: { members: { include: { membership: { include: { user: true } } } } },
      },
      matches: {
        orderBy: [{ round: "asc" }, { id: "asc" }],
        include: {
          games: { orderBy: { gameNumber: "asc" } },
          lineups: true,
          substitutions: true,
        },
      },
    },
  });
  if (!tournament) return null;

  return {
    ...tournament,
    entrants: tournament.entrants.map((e) => ({
      ...e,
      members: e.members.map((m) => ({
        membershipId: m.membershipId,
        name: m.membership.user.name,
        userId: m.membership.userId,
        skillLevel: m.membership.skillLevel,
      })),
    })),
  };
}

export async function pauseTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }

  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (
    tournament.status !== TournamentStatus.ENROLLING &&
    tournament.status !== TournamentStatus.ACTIVE
  ) {
    throw new TournamentNotPausableError(input.tournamentId);
  }

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { status: TournamentStatus.PAUSED },
  });
}

export async function cancelTournament(input: {
  tournamentId: string;
  requestedByUserId: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }

  const requesterMembership = await prisma.membership.findUnique({
    where: {
      userId_clubId: {
        userId: input.requestedByUserId,
        clubId: tournament.clubId,
      },
    },
  });
  if (
    requesterMembership?.role !== MembershipRole.ADMIN ||
    requesterMembership.status !== MembershipStatus.ACTIVE
  ) {
    throw new NotAdminError();
  }

  if (
    tournament.status !== TournamentStatus.ENROLLING &&
    tournament.status !== TournamentStatus.ACTIVE &&
    tournament.status !== TournamentStatus.PAUSED
  ) {
    throw new AlreadyFinishedError(input.tournamentId);
  }

  return prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { status: TournamentStatus.CANCELLED },
  });
}

/**
 * Sets (or clears) the tournament's start date. Allowed while the tournament
 * can still change — ENROLLING, ACTIVE, or PAUSED — and rejected once
 * archived (COMPLETED/CANCELLED). When the date is first set or changed, the
 * club's active members are emailed in the background.
 */
export async function setTournamentStartDate(input: {
  tournamentId: string;
  requestedByUserId: string;
  /** Parsed start date, or null to clear. */
  startsAt: Date | null;
  /** Origin of the request, used to build the email's tournament link. */
  origin: string;
}) {
  const tournament = await prisma.tournament.findUnique({
    where: { id: input.tournamentId },
  });
  if (!tournament) {
    throw new TournamentNotFoundError(input.tournamentId);
  }

  await requireAdminMembership(tournament.clubId, input.requestedByUserId);
  if (
    tournament.status === TournamentStatus.COMPLETED ||
    tournament.status === TournamentStatus.CANCELLED
  ) {
    throw new TournamentArchivedError(input.tournamentId);
  }

  const startsAtChanged =
    input.startsAt === null
      ? tournament.startsAt !== null
      : tournament.startsAt?.getTime() !== input.startsAt.getTime();

  const updated = await prisma.tournament.update({
    where: { id: input.tournamentId },
    data: { startsAt: input.startsAt },
  });

  if (startsAtChanged && input.startsAt !== null) {
    notifyInBackground(() =>
      notifyMembersOfTournamentStartDate({
        tournamentId: input.tournamentId,
        startsAt: input.startsAt!,
        origin: input.origin,
      }),
    );
  }

  return updated;
}
