"use client";

import { createContext, useContext, useState } from "react";

import { Button } from "@/components/ui/button";

const HoldOverrideContext = createContext(false);

/**
 * True inside a HeldScoreGate an admin has chosen to score anyway. The score
 * forms send it as `overrideHold`, which the server only honours for admins.
 */
export const useHoldOverride = () => useContext(HoldOverrideContext);

/**
 * Stands in for a match's score entry while one of its players has another
 * match that hasn't been scored yet (or is part-way through): says who and
 * where, and to score that one first. A club admin gets one extra
 * step, "Enter score anyway", for catching up on paper scores. Forfeiting is
 * not scoring and stays outside the gate.
 */
export default function HeldScoreGate({
  reason,
  canOverride,
  children,
}: {
  /** Why the match is waiting, e.g. "Gray's other match (Court 1) hasn't been scored yet." */
  reason: string;
  canOverride: boolean;
  children: React.ReactNode;
}) {
  const [overridden, setOverridden] = useState(false);

  if (overridden) {
    return (
      <HoldOverrideContext.Provider value>{children}</HoldOverrideContext.Provider>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-col items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-sm"
    >
      <p>
        <strong className="font-semibold">Waiting.</strong> {reason} Score that match
        first.
      </p>
      {canOverride && (
        <Button type="button" variant="outline" size="sm" onClick={() => setOverridden(true)}>
          Enter score anyway
        </Button>
      )}
    </div>
  );
}
