"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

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
    <div className="card" id="finalize-tournament">
      <span className="section-label">§02 · NEXT STEP · REVIEW & FINALIZE</span>

      {loadError && <p className="error-text">{loadError}</p>}

      {!loadError && !groups && <p className="muted">Loading pairing preview…</p>}

      {groups && (
        <>
          <p className="muted" style={{ lineHeight: 1.5 }}>
            Proposed entrants, auto-paired by skill. Reassign a member to a
            different entrant below if the pairing isn&apos;t right, then
            finalize.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {groups.map((group, groupIdx) => (
              <div key={groupIdx} className="match-box">
                <div className="match-line">
                  <span>Entrant {groupIdx + 1}</span>
                  <span className="muted" style={{ fontSize: "0.75rem" }}>
                    avg skill {group.avgSkill.toFixed(1)} · {group.members.length} member(s)
                  </span>
                </div>
                {group.members.map((m) => (
                  <div key={m.membershipId} className="header-row">
                    <span>{m.name}</span>
                    <select
                      value={groupIdx}
                      onChange={(e) =>
                        moveMember(m.membershipId, groupIdx, Number(e.target.value))
                      }
                    >
                      {groups.map((_, targetIdx) => (
                        <option key={targetIdx} value={targetIdx}>
                          Entrant {targetIdx + 1}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {submitError && <p className="error-text">{submitError}</p>}

          <button
            type="button"
            disabled={submitting}
            aria-busy={submitting}
            onClick={handleFinalize}
          >
            {submitting ? "Finalizing…" : "Finalize tournament"}
          </button>
        </>
      )}
    </div>
  );
}
