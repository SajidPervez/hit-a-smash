"use client";

import { useMemo, useState } from "react";
import { CheckIcon, LinkIcon, PrinterIcon, ShuffleIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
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
  type Bracket,
  type DrawState,
  type SeedingMode,
  type Slot,
} from "@/lib/bracketDraw";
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
  const [shareStatus, setShareStatus] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>("");

  const { bracket, problem } = useMemo(() => {
    const { entries, error } = parseEntries(text);
    if (error) return { bracket: null, problem: error };
    if (entries.length < MIN_ENTRIES) {
      return {
        bracket: null,
        problem: `Add at least ${MIN_ENTRIES} entries, one per line.`,
      };
    }
    return {
      bracket: buildBracket(seedEntries(entries, mode, seed)),
      problem: null,
    };
  }, [text, mode, seed]);

  function chooseMode(next: SeedingMode) {
    setMode(next);
    if (next === "shuffle") setSeed(newShuffleSeed());
  }

  async function copyLink() {
    const state: DrawState = { title, text, mode, seed };
    const url = `${window.location.origin}${window.location.pathname}?${buildShareQuery(state)}`;
    setShareUrl(url);
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("Link copied");
    } catch {
      // Clipboard blocked (insecure context, permissions): show the link instead.
      setShareStatus("Copy the link below");
    }
  }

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
              &ldquo;Ana / Ben&rdquo;. Add a skill from 1 (beginner) to 5
              (competitive) after #, like &ldquo;Ana / Ben #4&rdquo;, to seed by
              skill.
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
              {shareStatus === "Link copied" ? (
                <CheckIcon aria-hidden="true" />
              ) : (
                <LinkIcon aria-hidden="true" />
              )}
              Copy share link
            </Button>
            <Button
              type="button"
              onClick={() => window.print()}
              disabled={bracket === null}
            >
              <PrinterIcon aria-hidden="true" />
              Print
            </Button>
          </div>
          <div role="status" aria-live="polite" className="min-h-5 text-xs text-muted-foreground">
            {shareStatus}
          </div>
          {shareUrl && (
            <Input
              readOnly
              aria-label="Share link"
              value={shareUrl}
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
      </div>

      {bracket && (
        <BracketView
          bracket={bracket}
          title={title}
          showSkillNote={mode === "skill"}
        />
      )}
    </div>
  );
}

function BracketView({
  bracket,
  title,
  showSkillNote,
}: {
  bracket: Bracket;
  title: string;
  showSkillNote: boolean;
}) {
  const compact = bracket.size >= 32;
  return (
    <section
      aria-label="Your bracket"
      // Always paper-white, so it reads the same on screen and in print.
      className="overflow-x-auto rounded-xl bg-white p-5 text-black print:overflow-visible print:rounded-none print:p-0"
    >
      <h2 className="font-heading text-xl font-semibold">
        {title || "Badminton knockout bracket"}
      </h2>
      <p className="mt-0.5 text-xs text-neutral-600">
        {bracket.size}-draw
        {bracket.byes > 0
          ? `, ${bracket.byes} ${bracket.byes === 1 ? "bye" : "byes"} for the top ${bracket.byes === 1 ? "seed" : "seeds"}`
          : ""}
        {showSkillNote ? ". Seeded by skill level." : ""}
      </p>
      <div className="mt-4 flex min-w-max gap-6 print:min-w-0 print:gap-4">
        {bracket.rounds.map((round) => (
          <div key={round.label} className="flex w-52 flex-col print:w-44">
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-600 uppercase">
              {round.label}
            </h3>
            <ol className="flex flex-1 flex-col justify-around gap-3">
              {round.matches.map((match, i) => (
                <li
                  key={i}
                  className="overflow-hidden rounded border border-neutral-400"
                >
                  <SlotRow slot={match.slots[0]} compact={compact} />
                  <SlotRow slot={match.slots[1]} compact={compact} last />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}

function SlotRow({
  slot,
  compact,
  last = false,
}: {
  slot: Slot;
  compact: boolean;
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
          <span className="w-5 shrink-0 text-right text-[0.6875rem] text-neutral-500">
            {slot.seed}
          </span>
          <span className="truncate font-medium">{slot.name}</span>
        </>
      )}
      {slot.kind === "bye" && (
        <span className="pl-7 text-neutral-500 italic">Bye</span>
      )}
    </div>
  );
}
