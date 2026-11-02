/**
 * Wall-clock times in a named timezone, without a date library. Tournament
 * sessions are stored the way an admin thinks of them ("2026-11-08", "18:00"
 * in Europe/London); these helpers turn that into an instant and back for
 * display. Everything goes through Intl so DST is handled by the platform.
 */

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

const partsFormatter = new Map<string, Intl.DateTimeFormat>();
function formatterFor(timeZone: string) {
  let formatter = partsFormatter.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsFormatter.set(timeZone, formatter);
  }
  return formatter;
}

/** What the wall clock in `timeZone` reads at `epochMs`, as if it were UTC. */
function wallClockAsUtc(epochMs: number, timeZone: string): number {
  const part = Object.fromEntries(
    formatterFor(timeZone)
      .formatToParts(new Date(epochMs))
      .map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second);
}

/** UTC offset of `timeZone` at `epochMs`, in ms (positive east of UTC). */
function offsetAt(epochMs: number, timeZone: string): number {
  const wholeSeconds = Math.floor(epochMs / 1000) * 1000;
  return wallClockAsUtc(wholeSeconds, timeZone) - wholeSeconds;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The instant a wall-clock time ("YYYY-MM-DD", "HH:mm") happens in `timeZone`.
 * A time that happens twice (clocks go back) resolves to its first
 * occurrence; a time that never happens (clocks go forward) snaps forward to
 * the first real moment after the gap.
 */
export function zonedWallTimeToEpochMs(
  date: string,
  time: string,
  timeZone: string,
): number {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);

  // The offsets on either side of the target, a day apart, bracket any
  // single transition near it.
  const before = offsetAt(asUtc - DAY_MS, timeZone);
  const after = offsetAt(asUtc + DAY_MS, timeZone);
  const candidates = [...new Set([before, after])]
    .map((offset) => asUtc - offset)
    .filter((epochMs) => wallClockAsUtc(epochMs, timeZone) === asUtc)
    .sort((a, b) => a - b);

  return candidates[0] ?? asUtc - before;
}

/** Format an instant as wall-clock text in `timeZone`. */
export function formatInZone(
  epochMs: number,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone }).format(
    new Date(epochMs),
  );
}

/** "YYYY-MM-DD" of an instant on the wall clock of `timeZone`. */
export function zonedDateString(epochMs: number, timeZone: string): string {
  const d = new Date(wallClockAsUtc(epochMs, timeZone));
  return d.toISOString().slice(0, 10);
}
