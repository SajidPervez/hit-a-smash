/**
 * Weekdays as numbers 0-6 with 0 = Sunday (what Date#getUTCDay returns), and
 * calendar dates as "YYYY-MM-DD". Used to say which days a tournament's extra
 * sessions fall on. Pure and timezone-free: a date string is just a date.
 */

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export function weekdayOfDate(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/** The first date after `date` that falls on one of `weekdays` (any day if null). */
export function nextMatchingDate(date: string, weekdays: number[] | null): string {
  let next = addDays(date, 1);
  if (!weekdays || weekdays.length === 0) return next;
  for (let step = 0; step < 7 && !weekdays.includes(weekdayOfDate(next)); step++) {
    next = addDays(next, 1);
  }
  return next;
}

/** "3,6" -> [3, 6]; null or anything unusable -> null (every day). */
export function parseWeekdays(stored: string | null | undefined): number[] | null {
  if (!stored) return null;
  const days = [
    ...new Set(
      stored
        .split(",")
        .map((part) => Number(part))
        .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    ),
  ].sort((a, b) => a - b);
  return days.length === 0 || days.length === 7 ? null : days;
}

/** The inverse, for storing. Every day is stored as null. */
export function serializeWeekdays(weekdays: number[] | null): string | null {
  return weekdays && weekdays.length > 0 && weekdays.length < 7
    ? [...new Set(weekdays)].sort((a, b) => a - b).join(",")
    : null;
}

/** "Wednesdays", "Wednesdays and Saturdays", "Mondays, Wednesdays and Fridays". */
export function describeWeekdays(weekdays: number[] | null): string {
  if (!weekdays || weekdays.length === 0 || weekdays.length === 7) return "every day";
  const names = [...weekdays].sort((a, b) => a - b).map((day) => `${WEEKDAY_LONG[day]}s`);
  return names.length === 1
    ? names[0]
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
