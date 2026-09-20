"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Member = { membershipId: string; name: string };
type Group = { avgSkill: number; members: Member[] };

async function getFinalizeError(
  response: Response,
  fallback: string,
): Promise<string> {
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
    // Keep the panel usable if the server returns an empty error response.
  }
  return fallback;
}

export default function FinalizePanel({
  tournamentId,
  enrolledRosterKey,
}: {
  tournamentId: string;
  enrolledRosterKey: string;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/tournaments/${tournamentId}/finalize`)
      .then(async (response) => {
        if (!response.ok) {
          const message = await getFinalizeError(
            response,
            "Not ready to finalize yet",
          );
          if (!cancelled) {
            setGroups(null);
            setLoadError(message);
          }
          return;
        }

        try {
          const body = (await response.json()) as { groups?: Group[] };
          if (!cancelled) {
            setLoadError(null);
            setSubmitError(null);
            setGroups(body.groups ?? []);
          }
        } catch {
          if (!cancelled) {
            setGroups(null);
            setLoadError("Could not load pairing preview");
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGroups(null);
          setLoadError("Could not load pairing preview");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [tournamentId, enrolledRosterKey]);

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
          await getFinalizeError(response, "Could not finalize tournament"),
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

  return (
    <Card id="finalize-tournament">
      <CardHeader>
        <span className="eyebrow">§02 · FINALIZE</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loadError && <p className="text-sm text-destructive">{loadError}</p>}

        {!loadError && !groups && (
          <p className="text-sm text-muted-foreground">Loading pairing preview…</p>
        )}

        {groups && (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Proposed entrants, auto-paired by skill. Reassign a member to a
              different entrant below if the pairing isn&apos;t right. Generating
              locks the roster — no more enrolling or removing members after
              this point.
            </p>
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
                    <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                      avg skill {group.avgSkill.toFixed(1)} · {group.members.length} member(s)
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

            {submitError && <p className="text-sm text-destructive">{submitError}</p>}

            <Button
              type="button"
              size="lg"
              className="self-start"
              disabled={submitting}
              aria-busy={submitting}
              onClick={handleFinalize}
            >
              {submitting ? "Generating…" : "Generate schedule & bracket"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
