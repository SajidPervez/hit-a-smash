"use client";

import { useMemo, useState } from "react";
import { CheckIcon, LinkIcon, PrinterIcon, ShuffleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ADVANCE_OPTIONS,
  buildBracket,
  buildShareQuery,
  DEFAULT_STATE,
  EXAMPLE_TEXT,
  MAX_ENTRIES,
  MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  MIN_ENTRIES,
  parseEntries,
  seedEntries,
  type BestOf,
  type Bracket,
  type DrawFormat,
  type DrawState,
  type SeedingMode,
  type Slot,
} from "@/lib/bracketDraw";
import {
  buildGroupKnockout,
  buildGroupStage,
  groupCountError,
  maxGroups,
  suggestGroupCount,
  type GroupPlan,
} from "@/lib/groupDraw";
import { cn } from "@/lib/utils";

const MODES: { value: SeedingMode; label: string; hint: string }[] = [
  { value: "listed", label: "As listed", hint: "First line is seed 1" },
  { value: "shuffle", label: "Random shuffle", hint: "A fair random draw" },
  {
    value: "skill",
    label: "By skill",
    hint: "Highest skill first, ties shuffled",
  },
];

function newShuffleSeed(): number {
  return Math.floor(Math.random() * 1_000_000_000);
}

/**
 * The tool itself: type entries, pick how to seed them, get a knockout draw to
 * print or share. Runs in the browser; the draw lives in the share link, so
 * there is nothing to sign in to and nothing stored.
 */
export default function BracketGenerator({ initial }: { initial: DrawState }) {
  const [title, setTitle] = useState(initial.title);
  const [text, setText] = useState(initial.text);
  const [mode, setMode] = useState<SeedingMode>(initial.mode);
  const [seed, setSeed] = useState(initial.seed);
  const [format, setFormat] = useState<DrawFormat>(initial.format);
  const [groupCount, setGroupCount] = useState<number | null>(initial.groupCount);
  const [advance, setAdvance] = useState(initial.advance);
  const [groupBestOf, setGroupBestOf] = useState<BestOf>(initial.groupBestOf);
  const [earlyBestOf, setEarlyBestOf] = useState<BestOf>(initial.earlyBestOf);
  const [lateBestOf, setLateBestOf] = useState<BestOf>(initial.lateBestOf);
  // The last copied link, tied to the draw it was made for: it is shown only
  // while the draw is unchanged, so an old link never sits under a new bracket.
  const [shared, setShared] = useState<{
    query: string;
    url: string;
    status: string;
  } | null>(null);

  // How many groups the current entries can fill. A group count chosen
  // earlier (or read from a link) that no longer fits falls back to Auto.
  const entryTotal = useMemo(() => parseEntries(text).entries.length, [text]);
  const groupChoices = Array.from(
    { length: Math.max(0, maxGroups(entryTotal) - 1) },
    (_, i) => i + 2,
  );
  const effectiveGroupCount =
    groupCount !== null && groupChoices.includes(groupCount)
      ? groupCount
      : null;

  const { draw, problem } = useMemo((): {
    draw: Draw | null;
    problem: string | null;
  } => {
    const { entries, error } = parseEntries(text);
    if (error) return { draw: null, problem: error };
    if (entries.length < MIN_ENTRIES) {
      return {
        draw: null,
        problem: `Add at least ${MIN_ENTRIES} entries, one per line.`,
      };
    }
    const seeded = seedEntries(entries, mode, seed);
    if (format === "knockout") {
      return {
        draw: { kind: "knockout", bracket: buildBracket(seeded) },
        problem: null,
      };
    }
    const count = effectiveGroupCount ?? suggestGroupCount(entries.length) ?? 0;
    const countProblem = groupCountError(entries.length, count);
    if (countProblem) {
      return { draw: null, problem: countProblem };
    }
    return {
      draw: {
        kind: "groups",
        count,
        groups: buildGroupStage(seeded, count),
        bracket: buildGroupKnockout(count, advance),
      },
      problem: null,
    };
  }, [text, mode, seed, format, effectiveGroupCount, advance]);

  const bracket = draw?.bracket ?? null;
  const suggested = suggestGroupCount(entryTotal);

  const currentState: DrawState = {
    title,
    text,
    mode,
    seed,
    format,
    groupCount: effectiveGroupCount,
    advance,
    groupBestOf,
    earlyBestOf,
    lateBestOf,
  };
  const currentQuery = buildShareQuery(currentState);
  const shownShare = shared?.query === currentQuery ? shared : null;

  function chooseMode(next: SeedingMode) {
    setMode(next);
    if (next === "shuffle") setSeed(newShuffleSeed());
  }

  async function copyLink() {
    const query = currentQuery;
    const url = `${window.location.origin}${window.location.pathname}?${query}`;
    // Show the link first, so it is there to copy by hand if the clipboard is
    // blocked (insecure context, permissions).
    setShared({ query, url, status: "Copy the link below" });
    try {
      await navigator.clipboard.writeText(url);
      setShared({ query, url, status: "Link copied" });
    } catch {
      // Keep the "Copy the link below" status.
    }
  }

  const hasEarlyRounds = bracket !== null && bracket.rounds.length > 2;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-5 rounded-xl border border-border bg-card p-5 print:hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="bracket-title">Tournament name (optional)</Label>
            <Input
              id="bracket-title"
              value={title}
              maxLength={MAX_TITLE_LENGTH}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Friday club night"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="bracket-entries">Players or pairs, one per line</Label>
            <Textarea
              id="bracket-entries"
              value={text}
              maxLength={MAX_TEXT_LENGTH}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              spellCheck={false}
              aria-invalid={problem !== null}
              aria-describedby="bracket-entries-help"
              className="font-mono"
            />
            <p
              id="bracket-entries-help"
              className="text-xs text-muted-foreground"
            >
              {MIN_ENTRIES} to {MAX_ENTRIES} entries. Write a pair as
              &ldquo;Ana / Ben&rdquo;. To seed by skill, give each player a
              level from 1 (beginner) to 5 (competitive) after their name, like
              &ldquo;Ana #2 / Ben #4&rdquo;. A pair counts as the average of
              its players.
            </p>
            {problem && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {problem}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Seeding</legend>
            {MODES.map((m) => (
              <label
                key={m.value}
                className="flex cursor-pointer items-start gap-2.5 text-sm"
              >
                <input
                  type="radio"
                  name="seeding"
                  value={m.value}
                  checked={mode === m.value}
                  onChange={() => chooseMode(m.value)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="font-medium">{m.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {m.hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex flex-wrap gap-2">
            {mode !== "listed" && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setSeed(newShuffleSeed())}
              >
                <ShuffleIcon aria-hidden="true" />
                Shuffle again
              </Button>
            )}
            <Button type="button" variant="outline" onClick={copyLink}>
              {shownShare?.status === "Link copied" ? (
                <CheckIcon aria-hidden="true" />
              ) : (
                <LinkIcon aria-hidden="true" />
              )}
              Copy share link
            </Button>
            <Button
              type="button"
              onClick={() => window.print()}
              disabled={draw === null}
            >
              <PrinterIcon aria-hidden="true" />
              Print
            </Button>
          </div>
          <div role="status" aria-live="polite" className="min-h-5 text-xs text-muted-foreground">
            {shownShare?.status ?? ""}
          </div>
          {shownShare && (
            <Input
              readOnly
              aria-label="Share link"
              value={shownShare.url}
              onFocus={(e) => e.currentTarget.select()}
              className="text-xs"
            />
          )}
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setText(EXAMPLE_TEXT);
                setTitle(DEFAULT_STATE.title);
              }}
            >
              Load the example
            </Button>
          </div>
        </div>

        <div className="grid gap-5 border-t border-border pt-5 lg:col-span-2 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Format</legend>
            {FORMAT_OPTIONS.map((f) => (
              <label
                key={f.value}
                className="flex cursor-pointer items-start gap-2.5 text-sm"
              >
                <input
                  type="radio"
                  name="format"
                  value={f.value}
                  checked={format === f.value}
                  onChange={() => setFormat(f.value)}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="font-medium">{f.label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {f.hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {format === "groups" && (
              <>
                <SelectField
                  id="group-count"
                  label="Number of groups"
                  value={effectiveGroupCount === null ? "auto" : String(effectiveGroupCount)}
                  onChange={(v) => setGroupCount(v === "auto" ? null : Number(v))}
                >
                  <option value="auto">
                    {suggested ? `Auto (${suggested})` : "Auto"}
                  </option>
                  {groupChoices.map((n) => (
                    <option key={n} value={n}>
                      {n} groups
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  id="advance"
                  label="Go through from each group"
                  value={String(advance)}
                  onChange={(v) => setAdvance(Number(v))}
                >
                  {ADVANCE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? "Winner only" : "Top 2"}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  id="group-best-of"
                  label="Group matches"
                  value={String(groupBestOf)}
                  onChange={(v) => setGroupBestOf(v === "3" ? 3 : 1)}
                >
                  <BestOfOptions />
                </SelectField>
              </>
            )}
            {hasEarlyRounds && (
              <SelectField
                id="early-best-of"
                label="Knockout rounds before the semifinals"
                value={String(earlyBestOf)}
                onChange={(v) => setEarlyBestOf(v === "3" ? 3 : 1)}
              >
                <BestOfOptions />
              </SelectField>
            )}
            <SelectField
              id="late-best-of"
              label={bracket && bracket.rounds.length === 1 ? "Final" : "Semifinals and final"}
              value={String(lateBestOf)}
              onChange={(v) => setLateBestOf(v === "3" ? 3 : 1)}
            >
              <BestOfOptions />
            </SelectField>
          </div>
        </div>
      </div>

      {draw && (
        <DrawSheet
          draw={draw}
          title={title}
          showSkillNote={mode === "skill"}
          groupBestOf={groupBestOf}
          earlyBestOf={earlyBestOf}
          lateBestOf={lateBestOf}
          advance={advance}
        />
      )}
    </div>
  );
}

type Draw =
  | { kind: "knockout"; bracket: Bracket }
  | { kind: "groups"; count: number; groups: GroupPlan[]; bracket: Bracket };

const FORMAT_OPTIONS: { value: DrawFormat; label: string; hint: string }[] = [
  { value: "knockout", label: "Knockout only", hint: "Lose and you are out" },
  {
    value: "groups",
    label: "Group stage, then knockout",
    hint: "Everyone plays their group first",
  },
];

function BestOfOptions() {
  return (
    <>
      <option value="1">Single game</option>
      <option value="3">Best of 3 games</option>
    </>
  );
}

function SelectField({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-md border border-input bg-black/[0.03] px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-black/20"
      >
        {children}
      </select>
    </div>
  );
}

/** Empty boxes to write each game's score in: one for a single game, three for best of 3. */
function ScoreBoxes({ games }: { games: BestOf }) {
  return (
    <span aria-hidden="true" data-games={games} className="flex shrink-0 gap-0.5">
      {Array.from({ length: games }, (_, i) => (
        <span key={i} className="block h-5 w-6 rounded-sm border border-neutral-400" />
      ))}
    </span>
  );
}

function gamesText(games: BestOf): string {
  return games === 3 ? "best of 3 games" : "single game";
}

function DrawSheet({
  draw,
  title,
  showSkillNote,
  groupBestOf,
  earlyBestOf,
  lateBestOf,
  advance,
}: {
  draw: Draw;
  title: string;
  showSkillNote: boolean;
  groupBestOf: BestOf;
  earlyBestOf: BestOf;
  lateBestOf: BestOf;
  advance: number;
}) {
  const { bracket } = draw;
  const rounds = bracket.rounds.length;
  const heading =
    title ||
    (draw.kind === "groups"
      ? "Badminton group stage and knockout"
      : "Badminton knockout bracket");
  return (
    <section
      aria-label="Your draw"
      // Always paper-white, so it reads the same on screen and in print.
      className="flex flex-col gap-6 overflow-x-auto rounded-xl bg-white p-5 text-black print:overflow-visible print:rounded-none print:p-0"
    >
      <div>
        <h2 className="font-heading text-xl font-semibold">{heading}</h2>
        <p className="mt-0.5 text-xs text-neutral-600">
          {draw.kind === "groups"
            ? `${draw.count} groups, ${advance === 1 ? "winner" : "top 2"} of each go through to the knockout`
            : `${bracket.size}-draw${
                bracket.byes > 0
                  ? `, ${bracket.byes} ${bracket.byes === 1 ? "bye" : "byes"} for the top ${bracket.byes === 1 ? "seed" : "seeds"}`
                  : ""
              }`}
          {showSkillNote ? ". Seeded by skill level, a pair by the average of its players." : ""}
        </p>
      </div>

      {draw.kind === "groups" && (
        <section aria-label="Group stage" className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">
            Group stage ({gamesText(groupBestOf)})
          </h3>
          <div className="grid gap-4 md:grid-cols-2 print:grid-cols-2">
            {draw.groups.map((group) => (
              <GroupCard key={group.name} group={group} games={groupBestOf} />
            ))}
          </div>
          <p className="text-xs text-neutral-600">
            Rank each group by wins. If two entries are level, the
            head-to-head result decides. If three or more are level, use
            points scored divided by points conceded, then a coin toss.
          </p>
        </section>
      )}

      <section
        aria-label="Knockout"
        className="print:break-before-page"
      >
        {draw.kind === "groups" && (
          <h3 className="mb-3 text-sm font-semibold">
            Knockout (fill in the names from the groups)
          </h3>
        )}
        <div className="flex min-w-max gap-6 print:min-w-0 print:gap-4">
          {bracket.rounds.map((round, index) => {
            const games = index >= rounds - 2 ? lateBestOf : earlyBestOf;
            return (
              <div
                key={round.label}
                className={cn(
                  "flex flex-col",
                  games === 3 ? "w-64 print:w-56" : "w-52 print:w-44",
                )}
              >
                <h4 className="mb-2 text-xs font-semibold tracking-wide text-neutral-600 uppercase">
                  {round.label}
                  <span className="ml-1.5 font-normal tracking-normal normal-case">
                    · {games === 3 ? "best of 3" : "1 game"}
                  </span>
                </h4>
                <ol className="flex flex-1 flex-col justify-around gap-3">
                  {round.matches.map((match, i) => {
                    const played = !match.slots.some((s) => s.kind === "bye");
                    return (
                      <li
                        key={i}
                        className="overflow-hidden rounded border border-neutral-400"
                      >
                        <SlotRow
                          slot={match.slots[0]}
                          compact={bracket.size >= 32}
                          games={played ? games : null}
                          hideSeed={draw.kind === "groups"}
                        />
                        <SlotRow
                          slot={match.slots[1]}
                          compact={bracket.size >= 32}
                          games={played ? games : null}
                          hideSeed={draw.kind === "groups"}
                          last
                        />
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      </section>
    </section>
  );
}

function GroupCard({ group, games }: { group: GroupPlan; games: BestOf }) {
  return (
    <div className="break-inside-avoid rounded border border-neutral-400 p-3">
      <h4 className="text-sm font-semibold">{group.name}</h4>
      <table className="mt-2 w-full border-collapse text-xs">
        <caption className="sr-only">{group.name} standings</caption>
        <thead>
          <tr className="text-neutral-600">
            <th scope="col" className="py-1 pr-2 text-left font-medium">
              Entry
            </th>
            {["P", "W", "L", "PF", "PA"].map((h) => (
              <th key={h} scope="col" className="w-8 py-1 text-center font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {group.members.map((m) => (
            <tr key={m.seed} className="border-t border-neutral-300">
              <th scope="row" className="h-7 max-w-0 truncate pr-2 text-left font-medium">
                <span className="mr-1.5 text-[0.6875rem] font-normal text-neutral-500">
                  {m.seed}
                </span>
                {m.name}
              </th>
              {[0, 1, 2, 3, 4].map((c) => (
                <td key={c} className="border-l border-neutral-300" />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex flex-col gap-2">
        {group.rounds.map((round) => (
          <div key={round.round}>
            <h5 className="text-[0.6875rem] font-semibold tracking-wide text-neutral-600 uppercase">
              Round {round.round}
            </h5>
            <ul>
              {round.pairings.map((p, i) =>
                p.b === null ? (
                  <li
                    key={i}
                    className="border-b border-neutral-200 py-1 text-xs text-neutral-500 italic"
                  >
                    {p.a.name} has a rest
                  </li>
                ) : (
                  <li
                    key={i}
                    className="flex items-center gap-1.5 border-b border-neutral-200 py-1 text-xs"
                  >
                    <span className="min-w-0 flex-1 truncate">{p.a.name}</span>
                    <ScoreBoxes games={games} />
                    <span aria-hidden="true" className="text-neutral-400">
                      –
                    </span>
                    <ScoreBoxes games={games} />
                    <span className="min-w-0 flex-1 truncate text-right">
                      {p.b.name}
                    </span>
                  </li>
                ),
              )}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function SlotRow({
  slot,
  compact,
  games,
  hideSeed,
  last = false,
}: {
  slot: Slot;
  compact: boolean;
  /** Score boxes to show, or null for a match that is not played (a bye). */
  games: BestOf | null;
  hideSeed: boolean;
  last?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 px-2 text-sm",
        compact ? "h-6 text-xs" : "h-9",
        !last && "border-b border-neutral-300",
        slot.kind === "bye" && "bg-neutral-100",
      )}
    >
      {slot.kind === "player" && (
        <>
          {!hideSeed && (
            <span className="w-5 shrink-0 text-right text-[0.6875rem] text-neutral-500">
              {slot.seed}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate font-medium">{slot.name}</span>
        </>
      )}
      {slot.kind === "bye" && (
        <span className="pl-7 text-neutral-500 italic">Bye</span>
      )}
      {slot.kind !== "bye" && games !== null && (
        <>
          {slot.kind === "open" && <span className="flex-1" />}
          <ScoreBoxes games={games} />
        </>
      )}
    </div>
  );
}
