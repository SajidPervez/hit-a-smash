import { roundLabel } from "@/lib/rounds";
import { seedOrder } from "@/lib/seedOrder";

/**
 * Pure logic for the public bracket generator (/badminton-bracket-generator).
 * Nothing here touches the database or the session: the tool runs entirely in
 * the visitor's browser and its state travels in the share link.
 */

export const MIN_ENTRIES = 2;
export const MAX_ENTRIES = 64;
export const MAX_NAME_LENGTH = 60;
export const MAX_TITLE_LENGTH = 60;
/** Longest names text a share link may carry. */
export const MAX_TEXT_LENGTH = 6000;

export const SEEDING_MODES = ["listed", "shuffle", "skill"] as const;
export type SeedingMode = (typeof SEEDING_MODES)[number];

/** `skill` is the average of the entry's players' levels (1 to 5), or null if unrated. */
export type Entry = { name: string; skill: number | null };

export const EXAMPLE_TEXT = [
  "Ana #4 / Ben #3",
  "Chloe #3 / Dev #2",
  "Ella #5 / Finn #4",
  "Grace #2 / Hugo #2",
  "Iris #3 / Jon #3",
  "Kai #1 / Lena #2",
].join("\n");

export const FORMATS = ["knockout", "groups"] as const;
export type DrawFormat = (typeof FORMATS)[number];

/** Games per match: a single game, or best of 3. */
export type BestOf = 1 | 3;
export const MAX_GROUP_COUNT = 8;
export const ADVANCE_OPTIONS = [1, 2] as const;

export type DrawState = {
  title: string;
  text: string;
  mode: SeedingMode;
  /** PRNG seed for the shuffle, kept in the link so a shared draw is identical. */
  seed: number;
  /** Straight knockout, or a group stage that feeds a knockout. */
  format: DrawFormat;
  /** Number of groups; null lets the tool suggest one. Groups format only. */
  groupCount: number | null;
  /** Entries that go through from each group. Groups format only. */
  advance: number;
  groupBestOf: BestOf;
  /** Knockout rounds before the semifinals. */
  earlyBestOf: BestOf;
  /** Semifinals and final. */
  lateBestOf: BestOf;
};

export const DEFAULT_STATE: DrawState = {
  title: "",
  text: EXAMPLE_TEXT,
  mode: "listed",
  seed: 1,
  format: "knockout",
  groupCount: null,
  advance: 2,
  groupBestOf: 1,
  earlyBestOf: 1,
  lateBestOf: 1,
};

// ---------------------------------------------------------------- parsing --

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/g;

export type ParseResult = { entries: Entry[]; error: string | null };

/**
 * One entry per line. A pair or team is written with "/" between its players,
 * and each player can carry their own skill level, a "#1" to "#5" after the
 * name: "Ana #2 / Ben #4". The entry's skill is the average of its players'
 * levels (how the app records an entrant's skill). Give every player on a line
 * a level, or none. A "#" followed by any other number is just part of the name
 * ("Court #10"). Other invalid input is reported, never silently repaired.
 */
export function parseEntries(text: string): ParseResult {
  const entries: Entry[] = [];
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.replace(CONTROL_CHARS, " ").trim();
    if (line === "") continue;

    const names: string[] = [];
    const levels: (number | null)[] = [];
    for (const part of line.split("/")) {
      const piece = part.trim();
      const match = /^(.*?)\s*#\s*([1-5])\s*$/.exec(piece);
      const name = (match ? match[1] : piece).trim().replace(/\s+/g, " ");
      if (name === "") {
        return {
          entries: [],
          error: match
            ? `Add a name before the skill level ("${line}").`
            : `Add a name on both sides of "/" ("${line}").`,
        };
      }
      names.push(name);
      levels.push(match ? Number(match[2]) : null);
    }

    const rated = levels.filter((l): l is number => l !== null);
    if (rated.length > 0 && rated.length < levels.length) {
      return {
        entries: [],
        error: `Give every player a level, or none ("${line}"). For a pair, write "Ana #2 / Ben #4".`,
      };
    }
    const skill =
      rated.length === 0
        ? null
        : rated.reduce((sum, l) => sum + l, 0) / rated.length;

    const name = names.join(" / ");
    if (name.length > MAX_NAME_LENGTH) {
      return {
        entries: [],
        error: `Names can be up to ${MAX_NAME_LENGTH} characters ("${name.slice(0, 20)}…").`,
      };
    }
    entries.push({ name, skill });
    if (entries.length > MAX_ENTRIES) {
      return {
        entries: [],
        error: `A bracket holds up to ${MAX_ENTRIES} entries.`,
      };
    }
  }
  return { entries, error: null };
}

// ---------------------------------------------------------------- seeding --

/** mulberry32: a tiny seeded PRNG, so one number reproduces a shuffle. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: T[], seed: number): T[] {
  const out = [...items];
  const random = prng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Returns the entries in seed order (index 0 is seed 1).
 * - listed: the order typed.
 * - shuffle: a random order, reproducible from `seed`.
 * - skill: highest skill first (a pair by the average of its players), ties in
 *   random order; unrated entries last.
 */
export function seedEntries(
  entries: Entry[],
  mode: SeedingMode,
  seed: number,
): Entry[] {
  if (mode === "listed") return [...entries];
  const random = shuffled(entries, seed);
  if (mode === "shuffle") return random;
  return random.sort((a, b) => (b.skill ?? 0) - (a.skill ?? 0));
}

// ---------------------------------------------------------------- bracket --

export type Slot =
  | { kind: "player"; seed: number; name: string }
  | { kind: "bye" }
  | { kind: "open" };

export type BracketMatch = { slots: [Slot, Slot] };
export type BracketRound = { label: string; matches: BracketMatch[] };
export type Bracket = { size: number; byes: number; rounds: BracketRound[] };

/**
 * Builds a single-elimination bracket for 2..64 seeded entries. The field is
 * padded to the next power of two; the top seeds take the byes and are
 * already placed in round 2.
 */
export function buildBracket(seeded: Entry[]): Bracket {
  const n = seeded.length;
  if (n < MIN_ENTRIES || n > MAX_ENTRIES) {
    throw new RangeError(`A bracket needs ${MIN_ENTRIES} to ${MAX_ENTRIES} entries, got ${n}`);
  }
  let size = 2;
  while (size < n) size *= 2;

  const slotFor = (seedNumber: number): Slot =>
    seedNumber <= n
      ? { kind: "player", seed: seedNumber, name: seeded[seedNumber - 1].name }
      : { kind: "bye" };

  const order = seedOrder(size);
  let current: BracketMatch[] = [];
  for (let i = 0; i < order.length; i += 2) {
    current.push({ slots: [slotFor(order[i]), slotFor(order[i + 1])] });
  }
  const rounds: BracketRound[] = [
    { label: roundLabel(current.length), matches: current },
  ];

  while (current.length > 1) {
    const next: BracketMatch[] = [];
    for (let i = 0; i < current.length; i += 2) {
      next.push({
        slots: [advance(current[i]), advance(current[i + 1])],
      });
    }
    rounds.push({ label: roundLabel(next.length), matches: next });
    current = next;
  }
  return { size, byes: size - n, rounds };
}

/** Who is already known to win a match: the player facing a bye, if any. */
function advance(match: BracketMatch): Slot {
  const [a, b] = match.slots;
  if (a.kind === "bye" && b.kind === "player") return b;
  if (b.kind === "bye" && a.kind === "player") return a;
  return { kind: "open" };
}

// ------------------------------------------------------------------ share --

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Reads a share link's query. Each field that fails validation falls back to
 * its default; nothing from the URL is trusted beyond these checks.
 */
export function parseShareParams(params: Params): DrawState {
  const title = first(params.t);
  const text = first(params.n);
  const mode = first(params.m);
  const seed = first(params.s);
  const format = first(params.f);
  const groupCount = first(params.g);
  const advance = first(params.a);
  const bestOf = (value: string | undefined, fallback: BestOf): BestOf =>
    value === "1" ? 1 : value === "3" ? 3 : fallback;
  return {
    title:
      title !== undefined && title.length <= MAX_TITLE_LENGTH
        ? title.replace(CONTROL_CHARS, " ").trim()
        : DEFAULT_STATE.title,
    text:
      text !== undefined && text.length <= MAX_TEXT_LENGTH
        ? text
        : DEFAULT_STATE.text,
    mode: (SEEDING_MODES as readonly string[]).includes(mode ?? "")
      ? (mode as SeedingMode)
      : DEFAULT_STATE.mode,
    seed:
      seed !== undefined && /^\d{1,9}$/.test(seed)
        ? Number(seed)
        : DEFAULT_STATE.seed,
    format: (FORMATS as readonly string[]).includes(format ?? "")
      ? (format as DrawFormat)
      : DEFAULT_STATE.format,
    groupCount:
      groupCount !== undefined &&
      /^\d$/.test(groupCount) &&
      Number(groupCount) >= 2 &&
      Number(groupCount) <= MAX_GROUP_COUNT
        ? Number(groupCount)
        : DEFAULT_STATE.groupCount,
    advance:
      advance !== undefined && (ADVANCE_OPTIONS as readonly number[]).includes(Number(advance))
        ? Number(advance)
        : DEFAULT_STATE.advance,
    groupBestOf: bestOf(first(params.gb), DEFAULT_STATE.groupBestOf),
    earlyBestOf: bestOf(first(params.kb), DEFAULT_STATE.earlyBestOf),
    lateBestOf: bestOf(first(params.sb), DEFAULT_STATE.lateBestOf),
  };
}

/** The query string (no leading "?") that reproduces a draw. */
export function buildShareQuery(state: DrawState): string {
  const q = new URLSearchParams();
  if (state.title) q.set("t", state.title);
  q.set("n", state.text);
  q.set("m", state.mode);
  if (state.mode !== "listed") q.set("s", String(state.seed));
  q.set("f", state.format);
  if (state.format === "groups") {
    if (state.groupCount !== null) q.set("g", String(state.groupCount));
    q.set("a", String(state.advance));
    q.set("gb", String(state.groupBestOf));
  }
  q.set("kb", String(state.earlyBestOf));
  q.set("sb", String(state.lateBestOf));
  return q.toString();
}
