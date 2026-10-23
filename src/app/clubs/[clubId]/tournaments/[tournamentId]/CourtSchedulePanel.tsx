import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  describeSides,
  queuePositionLabel,
  type CourtQueue,
  type CourtWarning,
} from "@/server/clubs/courtSchedule";
import { cn } from "@/lib/utils";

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
}: {
  queues: CourtQueue[];
  warnings: CourtWarning[];
  showWarnings: boolean;
  /** Matches from this tournament aren't labelled with a tournament name. */
  currentTournamentId: string;
  currentMembershipId: string | null;
}) {
  const scheduled = queues.filter((queue) => queue.entries.length > 0);
  if (scheduled.length === 0) return null;

  const tournamentCount = new Set(
    scheduled.flatMap((queue) => queue.entries.map((e) => e.tournamentId)),
  ).size;

  return (
    <Card id="court-schedule">
      <CardHeader>
        <span className="eyebrow">COURT SCHEDULE</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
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
                {queue.entries.slice(0, SHOWN_PER_COURT).map((entry) => {
                  const mine = [...entry.sideA, ...entry.sideB].some(
                    (p) => p.membershipId === currentMembershipId,
                  );
                  return (
                    <li
                      key={entry.matchId}
                      className={cn(
                        "flex flex-col gap-0.5 rounded-md border border-transparent px-2 py-1.5 text-sm",
                        entry.position === 0 && "border-primary/40 bg-primary/5",
                        mine && "ring-1 ring-primary/50",
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={entry.position === 0 ? "default" : "outline"}
                          className="font-mono text-[0.6875rem] uppercase tracking-[0.08em]"
                        >
                          {queuePositionLabel(entry.position)}
                        </Badge>
                        <span className="font-medium">{describeSides(entry)}</span>
                        {mine && (
                          <span className="text-xs text-primary">(you)</span>
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {entry.stage === "KNOCKOUT" ? "Knockout" : `Round ${entry.round}`}
                        {tournamentCount > 1 && entry.tournamentId !== currentTournamentId
                          ? ` · ${entry.tournamentTitle}`
                          : ""}
                      </span>
                    </li>
                  );
                })}
              </ol>
              {queue.entries.length > SHOWN_PER_COURT && (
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
