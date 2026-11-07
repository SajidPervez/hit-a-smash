import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  describeSides,
  findMyMatches,
  queuePositionLabel,
  type CourtQueue,
  type CourtQueueEntry,
  type CourtWarning,
} from "@/server/clubs/courtSchedule";
import { cn } from "@/lib/utils";
import QueueMoveButtons from "./QueueMoveButtons";
import {
  formatPlannedTime,
  type PlannedMatch,
} from "@/server/tournaments/tournamentPlan";

/** How many queued matches each court lists before collapsing the rest. */
const SHOWN_PER_COURT = 4;

/**
 * Who plays on which court, in order. A court's first match is on court now,
 * the next is next, and so on. Visible to every member so players know where
 * and when to go; the warnings (a player in two places at once, or no rest
 * between matches) are for admins only.
 */
export default function CourtSchedulePanel({
  queues,
  warnings,
  showWarnings,
  currentTournamentId,
  currentMembershipId,
  planned = {},
  timeZone = null,
  nowMs,
  summary,
  holds = {},
  canReorder = false,
}: {
  queues: CourtQueue[];
  warnings: CourtWarning[];
  showWarnings: boolean;
  /** An admin: each queued match gets move earlier / later / play next buttons. */
  canReorder?: boolean;
  /** Matches from this tournament aren't labelled with a tournament name. */
  currentTournamentId: string;
  currentMembershipId: string | null;
  /** Estimated start of each drawn match of this tournament, by match id. */
  planned?: Record<string, PlannedMatch>;
  /** Timezone the estimates are shown in; null when nothing is planned. */
  timeZone?: string | null;
  /** When the estimates were made; a time on another day then shows its weekday. */
  nowMs?: number;
  /** Shown at the top of the card, e.g. the time plan's headline. */
  summary?: React.ReactNode;
  /**
   * Matches waiting on another match of one of their players, by match id,
   * with a short hint ("Score Imran's Court 2 match first"). A held match that
   * is on now or next shows as HELD; further back in the queue it looks like
   * any other, since it obviously can't be scored yet.
   */
  holds?: Record<string, string>;
}) {
  const scheduled = queues.filter((queue) => queue.entries.length > 0);
  if (scheduled.length === 0 && !summary) return null;

  const tournamentCount = new Set(
    scheduled.flatMap((queue) => queue.entries.map((e) => e.tournamentId)),
  ).size;
  const myMatches = findMyMatches(queues, currentMembershipId);

  /** The hint for a held match that is about to play, else nothing. */
  const heldHint = (entry: CourtQueueEntry) =>
    !entry.overdue && entry.position <= 1 ? holds[entry.matchId] : undefined;

  const roundLabel = (entry: CourtQueueEntry) => {
    const slot = planned[entry.matchId];
    return `${entry.stage === "KNOCKOUT" ? "Knockout" : `Round ${entry.round}`}${
      tournamentCount > 1 && entry.tournamentId !== currentTournamentId
        ? ` · ${entry.tournamentTitle}`
        : ""
    }${slot && timeZone ? ` · ${formatPlannedTime(slot.startMs, timeZone, nowMs)}` : ""}`;
  };

  return (
    <Card id="court-schedule">
      <CardHeader>
        <span className="eyebrow">
          {scheduled.length > 0 ? "COURT SCHEDULE" : "TIME PLAN"}
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {summary}
        {showWarnings && warnings.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {warnings.map((warning) => (
              <li
                key={warning.message}
                role="status"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm"
              >
                {warning.message}
              </li>
            ))}
          </ul>
        )}
        {myMatches.length > 0 && (
          <section
            aria-label="Your matches"
            className="rounded-lg border border-primary/40 bg-primary/5 p-3.5"
          >
            <div className="font-mono text-[0.8125rem] font-bold tracking-[0.06em]">
              YOUR MATCHES
            </div>
            <ol className="mt-2 flex flex-col gap-2">
              {myMatches.map(({ court, entry }) => (
                <li key={entry.matchId} className="flex flex-col gap-0.5 text-sm">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={entry.position === 0 && !heldHint(entry) ? "default" : "outline"}
                      className={cn(
                        "font-mono text-[0.6875rem] uppercase tracking-[0.08em]",
                        entry.overdue && "border-amber-500/50 text-amber-500",
                      )}
                    >
                      {entry.overdue
                        ? "overdue"
                        : heldHint(entry)
                          ? "held"
                          : queuePositionLabel(entry.position)}
                    </Badge>
                    <span className="font-mono text-xs font-bold tracking-[0.06em]">
                      {court.toUpperCase()}
                    </span>
                  </span>
                  <span className="font-medium">{describeSides(entry)}</span>
                  <span className="text-xs text-muted-foreground">
                    {roundLabel(entry)}
                    {entry.overdue && (
                      <span className="font-medium text-amber-500"> · enter the score</span>
                    )}
                  </span>
                  {/* An overdue match says what to do; the reason it can't be
                      scored yet is on its match card, where it matters. */}
                  {heldHint(entry) && (
                    <span className="text-xs text-amber-500">{heldHint(entry)}</span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {scheduled.map((queue) => (
            <div
              key={queue.courtId}
              className="rounded-lg border border-border bg-elevated p-3.5"
            >
              <div className="font-mono text-[0.8125rem] font-bold tracking-[0.06em]">
                {queue.label.toUpperCase()}
              </div>
              <ol className="mt-2 flex flex-col gap-2">
                {/* An admin who can reorder needs every match in reach. */}
                {(canReorder ? queue.entries : queue.entries.slice(0, SHOWN_PER_COURT)).map((entry, index) => {
                  const mine = [...entry.sideA, ...entry.sideB].some(
                    (p) => p.membershipId === currentMembershipId,
                  );
                  return (
                    <li
                      key={entry.matchId}
                      className={cn(
                        "flex flex-col gap-0.5 rounded-md border border-transparent px-2 py-1.5 text-sm",
                        entry.position === 0 &&
                          !heldHint(entry) &&
                          "border-primary/40 bg-primary/5",
                        (heldHint(entry) || entry.overdue) &&
                          "border-amber-500/40 bg-amber-500/5",
                        // A bar down the left edge, so "yours" never reads as "now",
                        // which owns the full blue border.
                        mine && "shadow-[inset_3px_0_0_0_var(--primary)]",
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={entry.position === 0 && !heldHint(entry) ? "default" : "outline"}
                          className={cn(
                            "font-mono text-[0.6875rem] uppercase tracking-[0.08em]",
                            entry.overdue && "border-amber-500/50 text-amber-500",
                          )}
                        >
                          {entry.overdue
                            ? "overdue"
                            : heldHint(entry)
                              ? "held"
                              : queuePositionLabel(entry.position)}
                        </Badge>
                        <span className="font-medium">{describeSides(entry)}</span>
                        {mine && (
                          <span className="text-xs text-primary">(you)</span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {roundLabel(entry)}
                        {entry.overdue && (mine || showWarnings) && (
                          <span className="font-medium text-amber-500"> · enter the score</span>
                        )}
                      </span>
                      {heldHint(entry) && (
                        <span className="text-xs text-amber-500">{heldHint(entry)}</span>
                      )}
                      {canReorder && !entry.overdue && (
                        <QueueMoveButtons
                          matchId={entry.matchId}
                          canMoveUp={index > 0}
                          canMoveDown={index < queue.entries.length - 1}
                          canPlayNext={entry.position >= 2}
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
              {!canReorder && queue.entries.length > SHOWN_PER_COURT && (
                <p className="mt-2 text-xs text-muted-foreground">
                  +{queue.entries.length - SHOWN_PER_COURT} more waiting
                </p>
              )}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
