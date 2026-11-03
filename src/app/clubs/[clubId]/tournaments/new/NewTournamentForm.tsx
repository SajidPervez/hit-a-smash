"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import {
  getKnockoutCutoffs,
  getMaximumEntrants,
  getPreferredKnockoutCutoff,
  getRequiredMembersForCutoff,
} from "@/lib/tournamentCapacity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

type Format = "SINGLES" | "DOUBLES" | "TEAM";
type Structure = "SINGLE_ELIMINATION" | "GROUP_KNOCKOUT";

const FORMAT_HINTS: Record<Format, string> = {
  SINGLES: "1 member per entrant",
  DOUBLES: "Pairs, auto-paired by skill",
  TEAM: "Squads of equal size",
};
async function getCreateTournamentError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    // The framework can return an empty or non-JSON error response for an
    // unhandled server exception. Keep the form usable in that case.
  }

  return response.status >= 500
    ? "Could not create tournament. The server returned an error."
    : "Could not create tournament.";
}

function MatchFormatField({
  labelId,
  label,
  bestOf3,
  onChange,
}: {
  labelId: string;
  label: string;
  bestOf3: boolean;
  onChange: (bestOf3: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label className="eyebrow" id={labelId}>
        {label}
      </Label>
      <RadioGroup
        aria-labelledby={labelId}
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        value={bestOf3 ? "BEST_OF_3" : "SINGLE_GAME"}
        onValueChange={(value) => onChange(value === "BEST_OF_3")}
      >
        {(
          [
            {
              value: "SINGLE_GAME",
              label: "SINGLE GAME",
              hint: "One game to 21 decides each match",
            },
            {
              value: "BEST_OF_3",
              label: "BEST OF 3",
              hint: "First to win 2 games takes the match",
            },
          ] as const
        ).map((o) => (
          <label
            key={o.value}
            className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-elevated p-3.5 transition-colors hover:border-primary/40 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/10"
          >
            <RadioGroupItem value={o.value} />
            <span className="flex flex-col gap-0.5">
              <span className="font-mono text-[0.8125rem] font-bold tracking-[0.06em]">
                {o.label}
              </span>
              <span className="text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
    </div>
  );
}

export type TournamentSettings = {
  id: string;
  title: string;
  format: Format;
  teamSize: number | null;
  structure: Structure;
  knockoutCutoff: number | null;
  bestOf3: boolean;
  knockoutBestOf3: boolean | null;
};

export default function NewTournamentForm({
  clubId,
  activeMemberCount,
  tournament,
}: {
  clubId: string;
  activeMemberCount: number;
  /** When set, the form edits this ENROLLING tournament instead of creating one. */
  tournament?: TournamentSettings;
}) {
  const isEdit = tournament !== undefined;
  const router = useRouter();
  const [title, setTitle] = useState(() =>
    tournament?.title ??
    `${new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
    }).format(new Date())} Tournament`,
  );
  const [format, setFormat] = useState<Format>(tournament?.format ?? "SINGLES");
  const [teamSize, setTeamSize] = useState(tournament?.teamSize ?? 3);
  const [structure, setStructure] = useState<Structure>(
    tournament?.structure ?? "SINGLE_ELIMINATION",
  );
  const [knockoutCutoff, setKnockoutCutoff] = useState(
    () =>
      tournament?.knockoutCutoff ??
      getPreferredKnockoutCutoff(activeMemberCount) ??
      2,
  );
  const [bestOf3, setBestOf3] = useState(tournament?.bestOf3 ?? false);
  // A tournament from before the knockout had its own setting follows the
  // group stage, so that is what the form shows for it.
  const [knockoutBestOf3, setKnockoutBestOf3] = useState(
    tournament?.knockoutBestOf3 ?? tournament?.bestOf3 ?? false,
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const maxPossibleEntrants = getMaximumEntrants(
    activeMemberCount,
    format,
    teamSize,
  );
  const cutoffOptions = getKnockoutCutoffs(maxPossibleEntrants);
  const selectedKnockoutCutoff =
    cutoffOptions.includes(knockoutCutoff)
      ? knockoutCutoff
      : getPreferredKnockoutCutoff(maxPossibleEntrants) ?? 2;
  const effectiveStructure =
    structure === "GROUP_KNOCKOUT" && cutoffOptions.length === 0
      ? "SINGLE_ELIMINATION"
      : structure;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch(
        isEdit
          ? `/api/tournaments/${tournament.id}`
          : `/api/clubs/${clubId}/tournaments`,
        {
        method: isEdit ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          format,
          ...(format === "TEAM" ? { teamSize } : {}),
          ...(effectiveStructure === "GROUP_KNOCKOUT"
            ? {
                structure: effectiveStructure,
                knockoutCutoff: selectedKnockoutCutoff,
                bestOf3,
                knockoutBestOf3,
              }
            : {}),
        }),
        },
      );

      if (!response.ok) {
        setError(await getCreateTournamentError(response));
        return;
      }

      try {
        const body = (await response.json()) as {
          tournament?: { id?: unknown };
        };
        if (typeof body.tournament?.id !== "string") {
          setError("Could not save tournament. The server returned an invalid response.");
          return;
        }
        router.push(`/clubs/${clubId}/tournaments/${body.tournament.id}`);
        router.refresh();
      } catch {
        setError("Could not save tournament. The server returned an invalid response.");
      }
    } catch {
      setError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Link
        href={
          isEdit
            ? `/clubs/${clubId}/tournaments/${tournament.id}`
            : `/clubs/${clubId}`
        }
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        {isEdit ? "Back to tournament" : "Back to club"}
      </Link>

      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <span className="eyebrow text-primary">
            {isEdit ? "EDIT EVENT" : "NEW EVENT"}
          </span>
          <CardTitle as="h1" className="text-2xl">
            {isEdit ? "Edit tournament settings" : "Create tournament"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-6 pt-6" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-2">
              <Label className="eyebrow" htmlFor="title">
                Tournament title
              </Label>
              <Input
                id="title"
                name="title"
                type="text"
                value={title}
                maxLength={100}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <span className="text-xs text-muted-foreground">
                Change the suggested month/year title if you want.
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <Label className="eyebrow" id="format-label">
                Format
              </Label>
              <RadioGroup
                aria-labelledby="format-label"
                className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                value={format}
                onValueChange={(value) => setFormat(value as Format)}
              >
                {(["SINGLES", "DOUBLES", "TEAM"] as const).map((f) => (
                  <div
                    key={f}
                    className="flex flex-col gap-1 rounded-lg border border-border bg-elevated p-3.5 transition-colors hover:border-primary/40 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/10"
                  >
                    <label className="flex cursor-pointer items-center gap-3">
                      <RadioGroupItem value={f} />
                      <span className="font-mono text-[0.8125rem] font-bold tracking-[0.06em]">
                        {f}
                      </span>
                    </label>
                    <span className="pl-7 text-xs text-muted-foreground">
                      {FORMAT_HINTS[f]}
                    </span>
                  </div>
                ))}
              </RadioGroup>
            </div>

            {format === "TEAM" && (
              <div className="flex flex-col gap-2">
                <Label className="eyebrow" htmlFor="teamSize">
                  Team size
                </Label>
                <Input
                  id="teamSize"
                  type="number"
                  min={2}
                  value={teamSize}
                  onChange={(e) => setTeamSize(Number(e.target.value))}
                  className="w-24 font-mono"
                />
              </div>
            )}

            <div className="flex flex-col gap-2">
              <Label className="eyebrow" id="structure-label">
                Structure
              </Label>
              <RadioGroup
                aria-labelledby="structure-label"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                value={effectiveStructure}
                onValueChange={(value) => setStructure(value as Structure)}
              >
                {(
                  [
                    { value: "SINGLE_ELIMINATION", label: "SINGLE ELIMINATION" },
                    { value: "GROUP_KNOCKOUT", label: "GROUP + KNOCKOUT" },
                  ] as const
                ).map((s) => {
                  const disabled =
                    s.value === "GROUP_KNOCKOUT" && cutoffOptions.length === 0;
                  return (
                    <label
                      key={s.value}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-elevated p-3.5 font-mono text-[0.8125rem] font-bold tracking-[0.06em] transition-colors hover:border-primary/40 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/10",
                        disabled && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <RadioGroupItem value={s.value} disabled={disabled} />
                      {s.label}
                    </label>
                  );
                })}
              </RadioGroup>
            </div>

            {cutoffOptions.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Group + knockout needs at least 2 possible entrants in this
                format. Add more active members or use single elimination.
              </p>
            )}

            {effectiveStructure === "GROUP_KNOCKOUT" && (
              <>
                <MatchFormatField
                  labelId="group-format-label"
                  label="Group stage format"
                  bestOf3={bestOf3}
                  onChange={setBestOf3}
                />

                <MatchFormatField
                  labelId="knockout-format-label"
                  label="Knockout format (final included)"
                  bestOf3={knockoutBestOf3}
                  onChange={setKnockoutBestOf3}
                />

                <div className="flex flex-col gap-2">
                  <Label className="eyebrow" id="cutoff-label">
                    Knockout cutoff
                  </Label>
                <RadioGroup
                  aria-labelledby="cutoff-label"
                  className="grid grid-cols-4 gap-2"
                  value={String(selectedKnockoutCutoff)}
                  onValueChange={(value) => setKnockoutCutoff(Number(value))}
                >
                  {cutoffOptions.map((cutoff) => (
                    <label
                      key={cutoff}
                      className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-elevated p-3 font-mono text-sm font-bold transition-colors hover:border-primary/40 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/10"
                    >
                      <RadioGroupItem value={String(cutoff)} />
                      {cutoff}
                    </label>
                  ))}
                </RadioGroup>
                <span className="text-xs text-muted-foreground">
                  With {activeMemberCount} active {format.toLowerCase()} players, this
                  supports up to {maxPossibleEntrants} entrants. Cutoff {selectedKnockoutCutoff}
                  {" "}requires at least{" "}
                  {getRequiredMembersForCutoff(selectedKnockoutCutoff, format, teamSize)} enrolled
                  players.
                </span>
                </div>
              </>
            )}

            <p className="rounded-lg border border-border bg-elevated p-3.5 text-sm leading-relaxed text-muted-foreground">
              {isEdit
                ? "Enrolled members stay enrolled. The cutoff is checked against the roster again when you finalize."
                : "Active members will enroll themselves once the tournament is created."}{" "}
              You finalize it when the roster&apos;s ready — Round 1 is
              generated at that point, not before.
              {effectiveStructure === "GROUP_KNOCKOUT" &&
                ` Entrants play a round-robin group stage first; the top ${selectedKnockoutCutoff} finishers then move into a seeded knockout bracket. Group matches are ${bestOf3 ? "best of 3 games" : "a single game to 21"}; knockout matches, final included, are ${knockoutBestOf3 ? "best of 3 games" : "a single game to 21"}.`}
            </p>

            {error && <p className="text-sm text-destructive">{error}</p>}

            <Button
              type="submit"
              size="lg"
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting
                ? isEdit
                  ? "Saving…"
                  : "Creating…"
                : isEdit
                  ? "Save changes"
                  : "Create tournament"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
