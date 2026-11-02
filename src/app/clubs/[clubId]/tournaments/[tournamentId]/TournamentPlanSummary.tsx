import { describeWeekdays } from "@/lib/weekdays";
import {
  formatPlannedDateTime,
  formatPlannedSessionRange,
  type TournamentPlan,
} from "@/server/tournaments/tournamentPlan";

/** Sessions listed before the rest fold into "and N more". */
const MAX_SESSION_ROWS = 8;

const plural = (count: number, noun: string, many = `${noun}s`) =>
  `${count} ${count === 1 ? noun : many}`;

/**
 * How long the tournament will take, given the court hours an admin set: the
 * number of sessions and days, and an estimated finish. Everything here is an
 * estimate that moves as results come in. A block, not a card: it sits at the
 * top of the court schedule card, which it belongs with.
 */
export default function TournamentPlanSummary({
  plan,
  isAdmin,
}: {
  plan: TournamentPlan;
  isAdmin: boolean;
}) {
  if (plan.status === "unplanned") return null;

  if (plan.status === "no-courts") {
    // Members have nothing to act on; the admin does.
    if (!isAdmin) return null;
    return (
      <p id="time-plan" className="text-sm text-muted-foreground">
        Add the club&apos;s courts on the club page to plan match times.
      </p>
    );
  }

  const { remainingMatches, placedInConfigured, extraSessions, endsAtMs } =
    plan;

  return (
    <section id="time-plan" className="flex flex-col gap-2 text-sm">
      <span className="eyebrow">TIME PLAN · ESTIMATE</span>
      {endsAtMs === null ? (
        <p>No matches left to schedule.</p>
      ) : (
        <p>
          About <strong>{plural(plan.sessionsNeeded, "session")}</strong> across{" "}
          <strong>{plural(plan.daysNeeded, "day")}</strong>, finishing around{" "}
          <strong>{formatPlannedDateTime(endsAtMs, plan.timeZone)}</strong>.
        </p>
      )}
      {plan.sessions.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[20rem] text-left text-sm">
            <caption className="sr-only">Sessions in the time plan</caption>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="py-1 pr-3 font-normal">
                  Session
                </th>
                <th scope="col" className="px-3 py-1 text-right font-normal">
                  Slots left
                </th>
                <th scope="col" className="py-1 pl-3 text-right font-normal">
                  Matches planned
                </th>
              </tr>
            </thead>
            <tbody>
              {plan.sessions.slice(0, MAX_SESSION_ROWS).map((session) => (
                <tr key={session.startMs} className="border-t border-border/60">
                  <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                    {formatPlannedSessionRange(session.startMs, session.endMs, plan.timeZone)}
                    {session.projected && (
                      <span className="ml-2 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                        projected
                      </span>
                    )}
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{session.slotsLeft}</td>
                  <td className="py-1.5 pl-3 text-right font-medium tabular-nums">
                    {session.planned}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {plan.sessions.length > MAX_SESSION_ROWS && (
            <p className="pt-1 text-xs text-muted-foreground">
              and {plural(plan.sessions.length - MAX_SESSION_ROWS, "more session")}
            </p>
          )}
        </div>
      )}
      {extraSessions > 0 && (
        <p
          role="status"
          className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2"
        >
          The sessions set up fit {placedInConfigured} of the {remainingMatches}{" "}
          matches still to play. About {plural(extraSessions, "more session")}{" "}
          like the last one {extraSessions === 1 ? "is" : "are"} needed,
          estimated on {describeWeekdays(plan.repeatWeekdays)}.
        </p>
      )}
      {isAdmin && plan.restWarningMatchIds.length > 0 && (
        <p className="text-muted-foreground">
          {plural(plan.restWarningMatchIds.length, "match", "matches")}{" "}
          {plan.restWarningMatchIds.length === 1 ? "is" : "are"} planned
          straight after another match for the same player, because there is no
          other way to keep every court busy.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {plan.matchMinutes} minutes per match. Later rounds are counted from the
        bracket and timed once they are drawn. Times shift as matches finish.
      </p>
    </section>
  );
}
