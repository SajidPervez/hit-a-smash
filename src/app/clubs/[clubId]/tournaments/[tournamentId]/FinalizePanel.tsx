"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LockIcon, LockOpenIcon, ShuffleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { summarizeBalance, teamStrength, trioStrength } from "@/lib/pairingBalance";
import { cn } from "@/lib/utils";

type Member = { membershipId: string; name: string; skill?: number };
type Group = { avgSkill: number; members: Member[] };
type Reserve = { membershipId: string; name: string };

type Preview = {
  groups: Group[];
  reserve?: Reserve | null;
  oddPlayerStrategy?: string | null;
  seed?: number;
  refill?: number;
  shownKeys?: string[];
  message?: string;
};

type OddPrompt = {
  kind: "choose" | "wait";
  playerCount: number;
  message: string;
};

type ErrorBody = { error?: string; code?: string; playerCount?: number };

async function readError(response: Response): Promise<ErrorBody> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") return body as ErrorBody;
  } catch {
    // Keep the panel usable if the server returns an empty error response.
  }
  return {};
}

const groupKey = (group: Group) =>
  group.members
    .map((m) => m.membershipId)
    .sort()
    .join(",");

const BALANCE_STYLES = {
  Good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-500",
  OK: "border-amber-500/30 bg-amber-500/10 text-amber-500",
  Poor: "border-destructive/30 bg-destructive/10 text-destructive",
} as const;

function balanceOf(groups: Group[], trio: boolean) {
  const withSkills = groups.filter(
    (g) => g.members.length > 0 && g.members.every((m) => typeof m.skill === "number"),
  );
  if (withSkills.length < 2) return null;
  return summarizeBalance(
    withSkills.map((g) =>
      trio && g.members.length === 3
        ? trioStrength(g.members.map((m) => m.skill!))
        : teamStrength(g.members.map((m) => m.skill!)),
    ),
  );
}

export default function FinalizePanel({
  tournamentId,
  enrolledRosterKey,
  draftPublishedAt = null,
  draftWithdrawn = false,
}: {
  tournamentId: string;
  enrolledRosterKey: string;
  /** ISO time the draft draw was last published to members, if it is. */
  draftPublishedAt?: string | null;
  /** A published draft was withdrawn automatically (the roster etc. changed). */
  draftWithdrawn?: boolean;
}) {
  const router = useRouter();
  const [publishing, setPublishing] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [oddPrompt, setOddPrompt] = useState<OddPrompt | null>(null);
  const [oddChoice, setOddChoice] = useState<"TRIO" | "RESERVE" | "WAIT">("TRIO");
  const [savingChoice, setSavingChoice] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [allowLessBalanced, setAllowLessBalanced] = useState(false);
  const [reshuffling, setReshuffling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Bumped to refetch the preview after the admin saves an odd-player choice.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/tournaments/${tournamentId}/finalize`)
      .then(async (response) => {
        if (cancelled) return;
        if (!response.ok) {
          const body = await readError(response);
          if (cancelled) return;
          setPreview(null);
          setGroups(null);
          if (response.status === 409 && body.code === "ODD_STRATEGY_REQUIRED") {
            setLoadError(null);
            setOddPrompt({
              kind: "choose",
              playerCount: body.playerCount ?? 0,
              message:
                body.error ??
                "Odd number of players. Choose how to handle the extra player.",
            });
          } else if (
            response.status === 409 &&
            body.code === "WAITING_FOR_EVEN_PLAYERS"
          ) {
            setLoadError(null);
            setOddPrompt({
              kind: "wait",
              playerCount: body.playerCount ?? 0,
              message: body.error ?? "Waiting for an even number of players.",
            });
          } else {
            setOddPrompt(null);
            setLoadError(body.error ?? "Not ready to finalize yet");
          }
          return;
        }

        try {
          const body = (await response.json()) as Preview;
          if (cancelled) return;
          setOddPrompt(null);
          setLoadError(null);
          setSubmitError(null);
          setNotice(null);
          setLocked(new Set());
          setPreview(body);
          setGroups(body.groups ?? []);
        } catch {
          if (!cancelled) {
            setPreview(null);
            setGroups(null);
            setLoadError("Could not load pairing preview");
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreview(null);
          setGroups(null);
          setOddPrompt(null);
          setLoadError("Could not load pairing preview");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tournamentId, enrolledRosterKey, reloadKey]);

  function moveMember(memberId: string, fromIndex: number, toIndex: number) {
    if (!groups || fromIndex === toIndex) return;
    const next = groups.map((g) => ({ ...g, members: [...g.members] }));
    const member = next[fromIndex].members.find((m) => m.membershipId === memberId);
    if (!member) return;
    next[fromIndex].members = next[fromIndex].members.filter(
      (m) => m.membershipId !== memberId,
    );
    next[toIndex].members = [...next[toIndex].members, member];
    setGroups(next);
    setNotice(null);
  }

  function toggleLock(group: Group) {
    const key = groupKey(group);
    setLocked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function saveOddChoice() {
    setSavingChoice(true);
    setSubmitError(null);
    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/odd-strategy`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ strategy: oddChoice }),
      });
      if (!response.ok) {
        setSubmitError(
          (await readError(response)).error ?? "Could not save your choice",
        );
        return;
      }
      setReloadKey((key) => key + 1);
    } catch {
      setSubmitError("Could not reach the server. Please try again.");
    } finally {
      setSavingChoice(false);
    }
  }

  async function handleReshuffle() {
    if (!groups || !preview) return;
    setReshuffling(true);
    setSubmitError(null);
    setNotice(null);
    try {
      const keys = new Set(groups.map(groupKey));
      const response = await fetch(`/api/tournaments/${tournamentId}/reshuffle`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          groups: groups.map((g) => g.members.map((m) => m.membershipId)),
          lockedPairs: groups
            .filter((g) => locked.has(groupKey(g)) && keys.has(groupKey(g)))
            .map((g) => g.members.map((m) => m.membershipId)),
          seed: preview.seed ?? 0,
          refill: preview.refill ?? 0,
          shownKeys: preview.shownKeys ?? [],
          allowLessBalanced,
        }),
      });
      if (!response.ok) {
        setSubmitError((await readError(response)).error ?? "Could not reshuffle");
        return;
      }
      const body = (await response.json()) as Preview;
      setPreview(body);
      setGroups(body.groups);
      setNotice(body.message ?? null);
    } catch {
      setSubmitError("Could not reach the server. Please try again.");
    } finally {
      setReshuffling(false);
    }
  }

  async function handlePublishDraft(withdraw: boolean) {
    if (!withdraw && !groups) return;
    setSubmitError(null);
    setNotice(null);
    setPublishing(true);
    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/draft-draw`, {
        method: withdraw ? "DELETE" : "PUT",
        ...(withdraw || !groups
          ? {}
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                groups: groups.map((g) => g.members.map((m) => m.membershipId)),
              }),
            }),
      });
      if (!response.ok) {
        setSubmitError(
          (await readError(response)).error ??
            (withdraw
              ? "Could not withdraw the draft draw"
              : "Could not publish the draft draw"),
        );
        return;
      }
      setNotice(
        withdraw
          ? "Draft draw withdrawn. Members no longer see it."
          : "Draft draw published. Members can now see it on the tournament page.",
      );
      router.refresh();
    } catch {
      setSubmitError("Could not reach the server. Please try again.");
    } finally {
      setPublishing(false);
    }
  }

  async function handleFinalize() {
    if (!groups) return;
    setSubmitError(null);
    setSubmitting(true);

    try {
      const response = await fetch(`/api/tournaments/${tournamentId}/finalize`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          groups: groups.map((g) => g.members.map((m) => m.membershipId)),
        }),
      });

      if (!response.ok) {
        setSubmitError(
          (await readError(response)).error ?? "Could not finalize tournament",
        );
        return;
      }

      router.refresh();
    } catch {
      setSubmitError("Could not reach the server. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const balance = groups ? balanceOf(groups, preview?.oddPlayerStrategy === "TRIO") : null;
  const canReshuffle = !!groups && groups.some((g) => g.members.length >= 2);

  return (
    <Card id="finalize-tournament">
      <CardHeader>
        <span className="eyebrow">§02 · FINALIZE</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {draftWithdrawn && !draftPublishedAt && (
          <div
            role="status"
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm"
          >
            <span className="font-medium">Draft draw withdrawn.</span> The draft
            members could see was removed because the enrolled players, the
            tournament settings or the odd-player choice changed. Members now
            see no draft. Review the pairing below and publish it again when
            you&apos;re ready.
          </div>
        )}
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}

        {oddPrompt && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5"
          >
            <p className="text-sm font-medium">
              {oddPrompt.kind === "choose"
                ? `Odd number of players (${oddPrompt.playerCount}). Choose how to handle the extra player.`
                : oddPrompt.message}
            </p>
            <fieldset className="flex flex-col gap-2 text-sm">
              <legend className="sr-only">Extra player handling</legend>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="odd-strategy"
                  className="mt-1"
                  checked={oddChoice === "TRIO"}
                  onChange={() => setOddChoice("TRIO")}
                />
                <span>
                  <span className="font-medium">Rotating trio</span> — one team of
                  three; two of them play each match and take turns sitting out.
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="odd-strategy"
                  className="mt-1"
                  checked={oddChoice === "RESERVE"}
                  onChange={() => setOddChoice("RESERVE")}
                />
                <span>
                  <span className="font-medium">Reserve player</span> — everyone
                  else is paired; the player with the fewest past sit-outs waits
                  on the side.
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2">
                <input
                  type="radio"
                  name="odd-strategy"
                  className="mt-1"
                  checked={oddChoice === "WAIT"}
                  onChange={() => setOddChoice("WAIT")}
                />
                <span>
                  <span className="font-medium">Wait</span> — pairing stays
                  blocked until someone enrolls or is removed.
                </span>
              </label>
            </fieldset>
            {submitError && <p className="text-sm text-destructive">{submitError}</p>}
            <Button
              type="button"
              className="self-start"
              disabled={savingChoice}
              aria-busy={savingChoice}
              onClick={saveOddChoice}
            >
              {savingChoice ? "Saving…" : "Apply choice"}
            </Button>
          </div>
        )}

        {!loadError && !oddPrompt && !groups && (
          <p className="text-sm text-muted-foreground">Loading pairing preview…</p>
        )}

        {groups && (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Proposed entrants, balanced by skill. Reshuffle for another equally
              balanced option, lock a pair to keep it together, or reassign a
              member to a different entrant below. Generating locks the roster —
              no more enrolling or removing members after this point.
            </p>

            {balance && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                    BALANCE_STYLES[balance.label],
                  )}
                >
                  Balance: {balance.label}
                </span>
                <span className="text-muted-foreground">
                  strongest to weakest team spread {balance.spread.toFixed(2)}
                </span>
              </div>
            )}

            {preview?.oddPlayerStrategy === "TRIO" && (
              <p className="rounded-lg border border-border bg-elevated p-3 text-sm">
                <span className="font-medium">Rotating trio:</span> the team of
                three counts as one entrant. Two members play each match and
                the lineup rotates automatically; you can change it per match.
              </p>
            )}

            {preview?.reserve && (
              <p className="rounded-lg border border-border bg-elevated p-3 text-sm">
                <span className="font-medium">Reserve:</span> {preview.reserve.name}{" "}
                sits out — not on any team.
              </p>
            )}

            <div className="flex flex-col gap-3">
              {groups.map((group, groupIdx) => (
                <div
                  key={groupIdx}
                  className="rounded-lg border border-border bg-elevated p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-mono text-[0.8125rem] font-bold tracking-[0.06em]">
                      ENTRANT {groupIdx + 1}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                        avg skill {group.avgSkill.toFixed(1)} · {group.members.length} member(s)
                      </span>
                      {canReshuffle && group.members.length >= 2 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-pressed={locked.has(groupKey(group))}
                          aria-label={`${locked.has(groupKey(group)) ? "Unlock" : "Lock"} entrant ${groupIdx + 1}`}
                          onClick={() => toggleLock(group)}
                        >
                          {locked.has(groupKey(group)) ? (
                            <LockIcon className="size-4" />
                          ) : (
                            <LockOpenIcon className="size-4" />
                          )}
                        </Button>
                      )}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-col gap-2">
                    {group.members.map((m) => (
                      <div
                        key={m.membershipId}
                        className="flex items-center justify-between gap-2 text-sm"
                      >
                        <span>{m.name}</span>
                        <Select
                          value={String(groupIdx)}
                          onValueChange={(value) =>
                            moveMember(m.membershipId, groupIdx, Number(value))
                          }
                        >
                          <SelectTrigger size="sm" aria-label={`Move ${m.name}`}>
                            {/* Render the label ourselves — the raw value is an index. */}
                            <SelectValue>
                              {(value: string) => `Entrant ${Number(value) + 1}`}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {groups.map((_, targetIdx) => (
                              <SelectItem key={targetIdx} value={String(targetIdx)}>
                                Entrant {targetIdx + 1}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {notice && (
              <p
                role="status"
                className="rounded-lg border border-border bg-elevated p-3 text-sm"
              >
                {notice}
              </p>
            )}
            {submitError && <p className="text-sm text-destructive">{submitError}</p>}

            <div className="flex flex-col gap-2 rounded-lg border border-border p-3.5">
              <p className="text-sm text-muted-foreground">
                {draftPublishedAt
                  ? "Members can see a draft of this draw. If you reshuffle or move anyone, update it so they see the latest."
                  : "Not ready to lock it in? Show members this proposed draw first. It's marked as not final, and you can still change it."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting || reshuffling || publishing}
                  aria-busy={publishing}
                  onClick={() => handlePublishDraft(false)}
                >
                  {publishing
                    ? "Saving…"
                    : draftPublishedAt
                      ? "Update draft shown to members"
                      : "Publish draft to members"}
                </Button>
                {draftPublishedAt && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={submitting || reshuffling || publishing}
                    onClick={() => handlePublishDraft(true)}
                  >
                    Withdraw draft
                  </Button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="lg"
                disabled={submitting || reshuffling}
                aria-busy={submitting}
                onClick={handleFinalize}
              >
                {submitting ? "Generating…" : "Generate schedule & bracket"}
              </Button>
              {canReshuffle && (
                <>
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    disabled={submitting || reshuffling}
                    aria-busy={reshuffling}
                    onClick={handleReshuffle}
                  >
                    <ShuffleIcon className="size-4" />
                    {reshuffling ? "Reshuffling…" : "Reshuffle"}
                  </Button>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={allowLessBalanced}
                      onChange={(e) => setAllowLessBalanced(e.target.checked)}
                    />
                    Allow less balanced
                  </label>
                </>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
