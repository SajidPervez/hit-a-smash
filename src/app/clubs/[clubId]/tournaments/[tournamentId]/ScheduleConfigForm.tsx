"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WEEKDAY_SHORT, describeWeekdays, weekdayOfDate } from "@/lib/weekdays";

/** Monday first, the way a week is usually laid out. */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

type SessionRow = { key: number; date: string; startTime: string; endTime: string };

/** "YYYY-MM-DD" the day after `date` (calendar arithmetic, no timezone). */
function dayAfter(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * Admin control for when the club's courts are available to this tournament:
 * a list of sessions (date, start, end) and the average minutes a match
 * takes. The planner turns that into estimated match times and a count of the
 * sessions the tournament needs. Times are wall-clock in the chosen timezone.
 */
export default function ScheduleConfigForm({
  tournamentId,
  initial,
  defaultDate,
}: {
  tournamentId: string;
  initial: {
    matchMinutes: number | null;
    timeZone: string | null;
    /** Weekdays (0 = Sunday) extra sessions fall on; null = every day. */
    repeatWeekdays: number[] | null;
    sessions: { date: string; startTime: string; endTime: string }[];
  };
  /** First date offered for a new session, "YYYY-MM-DD". */
  defaultDate: string;
}) {
  const router = useRouter();
  const [matchMinutes, setMatchMinutes] = useState(
    initial.matchMinutes ? String(initial.matchMinutes) : "20",
  );
  const [timeZone, setTimeZone] = useState(initial.timeZone ?? "");
  const [nextKey, setNextKey] = useState(initial.sessions.length);
  const [sessions, setSessions] = useState<SessionRow[]>(
    initial.sessions.map((session, key) => ({ key, ...session })),
  );
  // Which days extra sessions fall on. Null means "the weekday of the last
  // session" until the admin picks: right for a club that always plays on the
  // same day. A plan saved before this existed repeated every day, so it stays that way.
  const [pickedWeekdays, setPickedWeekdays] = useState<number[] | null>(
    initial.sessions.length > 0
      ? (initial.repeatWeekdays ?? [0, 1, 2, 3, 4, 5, 6])
      : null,
  );
  const lastDate = sessions.reduce<string | null>(
    (latest, row) => (row.date && (latest === null || row.date > latest) ? row.date : latest),
    null,
  );
  const weekdays =
    pickedWeekdays ?? (lastDate ? [weekdayOfDate(lastDate)] : []);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  /** A blank timezone means this device's own, resolved when saving. */
  const effectiveTimeZone = () => {
    if (timeZone.trim() !== "") return timeZone.trim();
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  };

  const touch = () => {
    setSaved(false);
    setError(null);
  };

  function addSession() {
    touch();
    const last = sessions[sessions.length - 1];
    setSessions([
      ...sessions,
      {
        key: nextKey,
        date: last ? dayAfter(last.date) : defaultDate,
        startTime: last?.startTime ?? "18:00",
        endTime: last?.endTime ?? "21:00",
      },
    ]);
    setNextKey(nextKey + 1);
  }

  function updateSession(key: number, patch: Partial<SessionRow>) {
    touch();
    setSessions(sessions.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function toggleWeekday(day: number) {
    touch();
    setPickedWeekdays(
      weekdays.includes(day) ? weekdays.filter((d) => d !== day) : [...weekdays, day],
    );
  }

  function removeSession(key: number) {
    touch();
    setSessions(sessions.filter((row) => row.key !== key));
  }

  async function save(clear: boolean) {
    setError(null);
    setSaving(true);
    const response = await fetch(`/api/tournaments/${tournamentId}/schedule`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        clear
          ? { timeZone: null, matchMinutes: null, repeatWeekdays: null, sessions: [] }
          : {
              timeZone: effectiveTimeZone(),
              matchMinutes: matchMinutes === "" ? null : Number(matchMinutes),
              repeatWeekdays: weekdays,
              sessions: sessions.map(({ date, startTime, endTime }) => ({
                date,
                startTime,
                endTime,
              })),
            },
      ),
    });
    setSaving(false);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        body && typeof body.error === "string"
          ? body.error
          : "Could not save the court hours",
      );
      return;
    }
    if (clear) {
      setSessions([]);
      setPickedWeekdays(null);
    }
    setSaved(true);
    router.refresh();
  }

  const hasSaved = initial.sessions.length > 0;

  return (
    <section aria-labelledby="court-hours-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id="court-hours-heading" className="eyebrow">
          COURT HOURS &amp; TIMING
        </h3>
        <span className="text-xs text-muted-foreground">
          {hasSaved
            ? `${initial.sessions.length} session${initial.sessions.length === 1 ? "" : "s"}, ${initial.matchMinutes} min per match`
            : "not set"}
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
        className="flex flex-col gap-3"
      >
        <p className="text-xs text-muted-foreground">
          When the courts are free for this tournament, and how long a match takes on
          average. Matches are planned across all of the club&apos;s courts, and the
          times shown to players are estimates that shift as matches finish.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="match-minutes" className="text-muted-foreground">
              Minutes per match
            </Label>
            <Input
              id="match-minutes"
              type="number"
              inputMode="numeric"
              min={5}
              max={180}
              value={matchMinutes}
              onChange={(e) => {
                touch();
                setMatchMinutes(e.target.value);
              }}
              className="w-28"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="schedule-timezone" className="text-muted-foreground">
              Timezone
            </Label>
            <Input
              id="schedule-timezone"
              list="schedule-timezones"
              placeholder="This device's timezone"
              value={timeZone}
              onChange={(e) => {
                touch();
                setTimeZone(e.target.value);
              }}
              className="w-56"
            />
            <datalist id="schedule-timezones">
              {["UTC", "Europe/London", "America/New_York", "America/Los_Angeles", "Asia/Dubai", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"].map(
                (zone) => (
                  <option key={zone} value={zone} />
                ),
              )}
            </datalist>
          </div>
        </div>

        <ul className="flex flex-col gap-2">
          {sessions.map((row, index) => (
            <li key={row.key} className="flex flex-wrap items-end gap-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`session-date-${row.key}`} className="text-muted-foreground">
                  Session {index + 1}
                </Label>
                <Input
                  id={`session-date-${row.key}`}
                  type="date"
                  value={row.date}
                  onChange={(e) => updateSession(row.key, { date: e.target.value })}
                  className="w-40"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`session-start-${row.key}`} className="text-muted-foreground">
                  From
                </Label>
                <Input
                  id={`session-start-${row.key}`}
                  type="time"
                  value={row.startTime}
                  onChange={(e) => updateSession(row.key, { startTime: e.target.value })}
                  className="w-28"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`session-end-${row.key}`} className="text-muted-foreground">
                  To
                </Label>
                <Input
                  id={`session-end-${row.key}`}
                  type="time"
                  value={row.endTime}
                  onChange={(e) => updateSession(row.key, { endTime: e.target.value })}
                  className="w-28"
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => removeSession(row.key)}
                aria-label={`Remove session ${index + 1}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm text-muted-foreground">Extra sessions repeat on</legend>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAY_ORDER.map((day) => (
              <label
                key={day}
                className="flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-sm has-[:checked]:border-primary/50 has-[:checked]:bg-primary/10"
              >
                <input
                  type="checkbox"
                  checked={weekdays.includes(day)}
                  onChange={() => toggleWeekday(day)}
                  className="accent-primary"
                />
                {WEEKDAY_SHORT[day]}
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            If the sessions above aren&apos;t enough, the time plan adds more on{" "}
            {describeWeekdays(weekdays)}, repeating the last session&apos;s hours.
          </p>
        </fieldset>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={addSession}>
            Add session
          </Button>
          <Button type="submit" size="sm" disabled={saving} aria-busy={saving}>
            {saving ? "Saving…" : "Save court hours"}
          </Button>
          {hasSaved && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => void save(true)}
            >
              Clear
            </Button>
          )}
          {saved && <span className="font-mono text-xs text-success">SAVED</span>}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
