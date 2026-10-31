import { describeWeekdays } from "@/lib/weekdays";
import {
  formatPlannedDateTime,
  type TournamentPlan,
} from "@/server/tournaments/tournamentPlan";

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
