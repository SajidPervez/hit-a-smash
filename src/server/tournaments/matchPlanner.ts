/**
 * Plans when and where a tournament's remaining matches are played, given the
 * court time an admin made available. Pure: no database, no clock (`nowMs` is
 * passed in), so the same inputs always give the same plan.
 *
 * Time is cut into slots of `matchMinutes`, in each session, and every slot is
 * a row of courts. Matches are placed greedily, in priority order, into the
 * earliest slot where they can go:
 *  - never straddling the end of a session,
 *  - never with the same player in two matches in one slot (hard rule),
 *  - with a rest slot between a player's matches in a session when that is
 *    possible, relaxed rather than leaving a court idle (flagged),
 *  - a later phase (round) only after every earlier phase has finished,
 *    because later rounds are drawn only once the previous round is decided.
 *
 * The plan is an estimate: callers recompute it on every read, so it shifts
 * as matches finish early or late.
 */

export type PlanSession = { id: string; startMs: number; endMs: number };

export type PlanItem = {
  id: string;
  /** Barrier group: every item of a lower phase is done before this starts. */
  phase: number;
  round: number;
  /** Creation order; breaks ties within a round. */
  order: number;
  /**
   * An admin's place in the play order (see playOrder.ts). Within a phase,
   * ranked items go first, lowest rank first, whatever their round.
   */
  rank?: number | null;
  /** Everyone who plays (lineup, else the whole entrant). [] for a placeholder. */
  playerIds: string[];
  /** Court an admin already queued this match on, if any. */
  pinnedCourtId: string | null;
  /** Already underway: takes the first slot, on its own court if it has one. */
  inProgress: boolean;
  /** A match not drawn yet, projected from the bracket shape. */
  projected: boolean;
};

export type Placement = {
  itemId: string;
  courtId: string;
  /** Null for a projected session beyond the ones the admin configured. */
  sessionId: string | null;
  startMs: number;
  endMs: number;
  projected: boolean;
  /** True when the court wasn't pinned by an admin: advisory only. */
  suggestedCourt: boolean;
  /** Placed straight after one of the same players' matches (no rest slot). */
  restWarning: boolean;
};

/** How full one session is in the plan. */
export type SessionUsage = {
  /** Null for a projected session beyond the ones the admin set up. */
  sessionId: string | null;
  startMs: number;
  endMs: number;
  projected: boolean;
  /** Whole match slots left per court (from now, if it is under way). */
  capacitySlots: number;
  /** Matches the plan puts in this session, drawn or projected. */
  placed: number;
};

export type PlanResult = {
  placements: Placement[];
  /** Items that could not be placed (no courts, or no sessions at all). */
  unplacedIds: string[];
  /** How many placements fall inside the sessions the admin configured. */
  placedInConfigured: number;
  /** Sessions touched, configured or projected. */
  sessionsNeeded: number;
  /** Distinct calendar days touched. */
  daysNeeded: number;
  /** Projected extra sessions beyond the configured ones. */
  extraSessions: number;
  /** End of the last placed match; null when nothing was placed. */
  endsAtMs: number | null;
  /**
   * Every session still ahead (or under way) with its room and what the plan
   * puts in it, in time order. Projected sessions appear only if used.
   */
  sessions: SessionUsage[];
};

export type PlanInput = {
  nowMs: number;
  sessions: PlanSession[];
  matchMinutes: number;
  /** In club order; the planner fills them first to last. */
  courtIds: string[];
  items: PlanItem[];
  /** Slots of rest wanted between a player's matches in one session. */
  restSlots?: number;
  /**
   * Where the nth (1, 2, 3...) projected session after `base` goes. Defaults
   * to +24h each; callers pick the days that fit their club (say, only
   * Wednesdays) and keep the wall clock steady across DST.
   */
  projectSession?: (
    base: { startMs: number; endMs: number },
    nth: number,
  ) => { startMs: number; endMs: number };
  /** Calendar day an instant falls on. Defaults to the UTC date. */
  dayKey?: (ms: number) => string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Safety cap on projected sessions, so a bad input can't loop forever. */
const MAX_PROJECTED_SESSIONS = 200;

/**
 * Play order: phase, then an admin's rank (ranked first), then round, then
 * creation order.
 */
export function comparePlanPriority(
  a: Pick<PlanItem, "phase" | "round" | "order" | "rank">,
  b: Pick<PlanItem, "phase" | "round" | "order" | "rank">,
): number {
  const rankA = a.rank ?? Number.POSITIVE_INFINITY;
  const rankB = b.rank ?? Number.POSITIVE_INFINITY;
  return (
    a.phase - b.phase ||
    (rankA === rankB ? 0 : rankA < rankB ? -1 : 1) ||
    a.round - b.round ||
    a.order - b.order
  );
}

type Slot = {
  sessionKey: string;
  sessionId: string | null;
  startMs: number;
  endMs: number;
  projected: boolean;
};

export function planSchedule(input: PlanInput): PlanResult {
  const {
    nowMs,
    courtIds,
    matchMinutes,
    restSlots = 1,
    projectSession = (base, nth) => ({
      startMs: base.startMs + nth * DAY_MS,
      endMs: base.endMs + nth * DAY_MS,
    }),
    dayKey = (ms) => new Date(ms).toISOString().slice(0, 10),
  } = input;
  const matchMs = matchMinutes * 60_000;

  const empty: PlanResult = {
    placements: [],
    unplacedIds: input.items.map((item) => item.id),
    placedInConfigured: 0,
    sessionsNeeded: 0,
    daysNeeded: 0,
    extraSessions: 0,
    endsAtMs: null,
    sessions: [],
  };
  if (input.items.length === 0) return { ...empty, unplacedIds: [] };
  if (courtIds.length === 0 || input.sessions.length === 0 || !(matchMs > 0)) {
    return empty;
  }

  // ---- The timeline of slots, extended on demand --------------------------
  const allSessions = [...input.sessions].sort((a, b) => a.startMs - b.startMs);
  const lastSession = allSessions[allSessions.length - 1];
  const upcoming = allSessions.filter((session) => session.endMs > nowMs);
  let nextConfigured = 0;
  let projectedCount = 0;
  let projectedDay = 0;
  const slots: Slot[] = [];

  // Room in each session, by key. Configured sessions are known up front, so
  // one the plan never needed to open still reports its spare room.
  const capacityOf = (startMs: number, endMs: number) =>
    Math.max(0, Math.floor((endMs - Math.max(startMs, nowMs)) / matchMs));
  const usage = new Map<string, SessionUsage>();
  for (const session of upcoming) {
    usage.set(session.id, {
      sessionId: session.id,
      startMs: session.startMs,
      endMs: session.endMs,
      projected: false,
      capacitySlots: capacityOf(session.startMs, session.endMs),
      placed: 0,
    });
  }

  const addSlots = (
    key: string,
    id: string | null,
    startMs: number,
    endMs: number,
    projected: boolean,
  ) => {
    // The session already under way starts from now, not from its opening.
    const first = Math.max(startMs, nowMs);
    const count = Math.floor((endMs - first) / matchMs);
    if (projected && !usage.has(key)) {
      usage.set(key, {
        sessionId: null,
        startMs,
        endMs,
        projected: true,
        capacitySlots: capacityOf(startMs, endMs),
        placed: 0,
      });
    }
    for (let i = 0; i < count; i++) {
      slots.push({
        sessionKey: key,
        sessionId: id,
        startMs: first + i * matchMs,
        endMs: first + (i + 1) * matchMs,
        projected,
      });
    }
    return count;
  };

  const extend = (): boolean => {
    for (;;) {
      if (nextConfigured < upcoming.length) {
        const session = upcoming[nextConfigured++];
        if (addSlots(session.id, session.id, session.startMs, session.endMs, false) > 0) {
          return true;
        }
        continue;
      }
      if (projectedCount >= MAX_PROJECTED_SESSIONS) return false;
      // Projected sessions repeat the last real one on following days, and
      // only the ones still ahead of now are worth planning into.
      let projected: { startMs: number; endMs: number };
      do {
        projectedDay++;
        projected = projectSession(lastSession, projectedDay);
      } while (projected.endMs <= nowMs && projectedDay < 10_000);
      projectedCount++;
      const key = `projected-${projectedCount}`;
      if (addSlots(key, null, projected.startMs, projected.endMs, true) > 0) {
        return true;
      }
      // A projected session shorter than one match can never hold anything;
      // give up rather than spin through the whole cap.
      if (lastSession.endMs - lastSession.startMs < matchMs) return false;
    }
  };

  // ---- Items, in play order ------------------------------------------------
  const sorted = [...input.items].sort(comparePlanPriority);
  const remaining = sorted.filter((item) => !item.inProgress);
  const inProgress = sorted.filter((item) => item.inProgress);

  const phaseRemaining = new Map<number, number>();
  const phaseLastSlot = new Map<number, number>();
  for (const item of sorted) {
    phaseRemaining.set(item.phase, (phaseRemaining.get(item.phase) ?? 0) + 1);
  }
  const phases = [...phaseRemaining.keys()].sort((a, b) => a - b);

  const pinnedQueues = new Map<string, string[]>();
  for (const item of sorted) {
    if (item.pinnedCourtId && courtIds.includes(item.pinnedCourtId)) {
      const queue = pinnedQueues.get(item.pinnedCourtId) ?? [];
      queue.push(item.id);
      pinnedQueues.set(item.pinnedCourtId, queue);
    }
  }
  const leavePinnedQueue = (item: PlanItem) => {
    const queue = item.pinnedCourtId ? pinnedQueues.get(item.pinnedCourtId) : undefined;
    const at = queue?.indexOf(item.id) ?? -1;
    if (queue && at >= 0) queue.splice(at, 1);
  };

  // slot index -> players in it / courts used.
  const playersInSlot: Set<string>[] = [];
  const usedCourts: Set<string>[] = [];
  const placements: Placement[] = [];
  /** Slot index of each placement, parallel to `placements`. */
  const placementSlots: number[] = [];

  const place = (item: PlanItem, slotIndex: number, courtId: string, restWarning: boolean) => {
    const slot = slots[slotIndex];
    placements.push({
      itemId: item.id,
      courtId,
      sessionId: slot.sessionId,
      startMs: slot.startMs,
      endMs: slot.endMs,
      projected: item.projected,
      suggestedCourt: item.pinnedCourtId !== courtId,
      restWarning,
    });
    placementSlots.push(slotIndex);
    for (const player of item.playerIds) playersInSlot[slotIndex].add(player);
    usedCourts[slotIndex].add(courtId);
    phaseRemaining.set(item.phase, (phaseRemaining.get(item.phase) ?? 1) - 1);
    phaseLastSlot.set(
      item.phase,
      Math.max(phaseLastSlot.get(item.phase) ?? -1, slotIndex),
    );
    leavePinnedQueue(item);
  };

  const ensureSlot = (slotIndex: number): boolean => {
    while (slots.length <= slotIndex) {
      if (!extend()) return false;
    }
    while (playersInSlot.length < slots.length) {
      playersInSlot.push(new Set());
      usedCourts.push(new Set());
    }
    return true;
  };

  /** Everything in an earlier phase is placed, in an earlier slot. */
  const barrierOpen = (item: PlanItem, slotIndex: number) =>
    phases.every(
      (phase) =>
        phase >= item.phase ||
        ((phaseRemaining.get(phase) ?? 0) === 0 &&
          (phaseLastSlot.get(phase) ?? -1) < slotIndex),
    );

  const restedBefore = (item: PlanItem, slotIndex: number) => {
    const here = slots[slotIndex].sessionKey;
    for (let back = 1; back <= restSlots; back++) {
      const prev = slotIndex - back;
      if (prev < 0 || slots[prev].sessionKey !== here) break;
      if (item.playerIds.some((player) => playersInSlot[prev].has(player))) return false;
    }
    return true;
  };

  const canUseCourt = (item: PlanItem, courtId: string) => {
    if (!item.pinnedCourtId || !courtIds.includes(item.pinnedCourtId)) return true;
    // A queued match waits its turn on its own court.
    return item.pinnedCourtId === courtId && pinnedQueues.get(courtId)?.[0] === item.id;
  };

  const pick = (slotIndex: number, courtId: string, requireRest: boolean): number => {
    for (let i = 0; i < remaining.length; i++) {
      const item = remaining[i];
      if (!barrierOpen(item, slotIndex)) {
        // Items are in phase order, so nothing later can be open either.
        break;
      }
      if (!canUseCourt(item, courtId)) continue;
      if (item.playerIds.some((player) => playersInSlot[slotIndex].has(player))) continue;
      if (requireRest && !restedBefore(item, slotIndex)) continue;
      return i;
    }
    return -1;
  };

  // ---- Matches already under way take the first slot -----------------------
  if (inProgress.length > 0 && !ensureSlot(0)) {
    remaining.push(...inProgress);
    remaining.sort(comparePlanPriority);
  } else if (inProgress.length > 0) {
    for (const item of inProgress) {
      const preferred =
        item.pinnedCourtId && !usedCourts[0].has(item.pinnedCourtId)
          ? item.pinnedCourtId
          : courtIds.find((courtId) => !usedCourts[0].has(courtId));
      if (preferred === undefined) {
        // More matches under way than courts: the rest queue like any other.
        remaining.push(item);
        continue;
      }
      place(item, 0, preferred, false);
    }
    remaining.sort(comparePlanPriority);
  }

  // ---- Fill slots, earliest first ------------------------------------------
  for (let s = 0; remaining.length > 0; s++) {
    if (!ensureSlot(s)) break;
    for (const requireRest of [true, false]) {
      for (const courtId of courtIds) {
        if (usedCourts[s].has(courtId)) continue;
        const at = pick(s, courtId, requireRest);
        if (at < 0) continue;
        const [item] = remaining.splice(at, 1);
        place(item, s, courtId, !requireRest && !restedBefore(item, s));
      }
    }
  }

  const sessionKeys = new Set<string>();
  const days = new Set<string>();
  let placedInConfigured = 0;
  let endsAtMs: number | null = null;
  const projectedKeys = new Set<string>();
  for (const [at, placement] of placements.entries()) {
    const key = slots[placementSlots[at]].sessionKey;
    sessionKeys.add(key);
    const used = usage.get(key);
    if (used) used.placed++;
    days.add(dayKey(placement.startMs));
    if (placement.sessionId) placedInConfigured++;
    else projectedKeys.add(key);
    endsAtMs = Math.max(endsAtMs ?? 0, placement.endMs);
  }

  return {
    placements,
    unplacedIds: remaining.map((item) => item.id),
    placedInConfigured,
    sessionsNeeded: sessionKeys.size,
    daysNeeded: days.size,
    extraSessions: projectedKeys.size,
    endsAtMs,
    sessions: [...usage.values()]
      .filter((session) =>
        session.projected ? session.placed > 0 : session.capacitySlots > 0 || session.placed > 0,
      )
      .sort((a, b) => a.startMs - b.startMs),
  };
}
