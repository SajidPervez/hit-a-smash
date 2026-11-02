import { describe, expect, it } from "vitest";
import {
  formatInZone,
  isValidTimeZone,
  zonedDateString,
  zonedWallTimeToEpochMs,
} from "./zonedTime";

const iso = (ms: number) => new Date(ms).toISOString();

describe("isValidTimeZone", () => {
  it("accepts IANA names and rejects junk", () => {
    expect(isValidTimeZone("Europe/London")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});

describe("zonedWallTimeToEpochMs", () => {
  it("applies the offset in force on that date", () => {
    expect(iso(zonedWallTimeToEpochMs("2026-07-01", "18:00", "Europe/London"))).toBe(
      "2026-07-01T17:00:00.000Z",
    );
    expect(iso(zonedWallTimeToEpochMs("2026-12-01", "18:00", "Europe/London"))).toBe(
      "2026-12-01T18:00:00.000Z",
    );
    expect(iso(zonedWallTimeToEpochMs("2026-11-08", "18:00", "America/New_York"))).toBe(
      "2026-11-08T23:00:00.000Z",
    );
  });

  it("handles half-hour offsets and a plain UTC zone", () => {
    expect(iso(zonedWallTimeToEpochMs("2026-11-08", "09:00", "Asia/Kolkata"))).toBe(
      "2026-11-08T03:30:00.000Z",
    );
    expect(iso(zonedWallTimeToEpochMs("2026-11-08", "09:00", "UTC"))).toBe(
      "2026-11-08T09:00:00.000Z",
    );
  });

  it("snaps a time that clocks skip forward to just after the gap", () => {
    // London 2026-03-29: 01:00 GMT jumps to 02:00 BST, so 01:30 never happens.
    expect(iso(zonedWallTimeToEpochMs("2026-03-29", "01:30", "Europe/London"))).toBe(
      "2026-03-29T01:30:00.000Z",
    );
  });

  it("takes the first occurrence of a time that happens twice", () => {
    // London 2026-10-25: 02:00 BST falls back to 01:00 GMT, so 01:30 happens twice.
    expect(iso(zonedWallTimeToEpochMs("2026-10-25", "01:30", "Europe/London"))).toBe(
      "2026-10-25T00:30:00.000Z",
    );
  });
});

describe("formatInZone / zonedDateString", () => {
  it("reads an instant back as wall-clock text in the zone", () => {
    const ms = Date.parse("2026-07-01T17:20:00.000Z");
    expect(
      formatInZone(ms, "Europe/London", { hour: "numeric", minute: "2-digit" }),
    ).toBe("6:20 PM");
    expect(zonedDateString(ms, "Europe/London")).toBe("2026-07-01");
  });

  it("rolls the date over with the zone", () => {
    const ms = Date.parse("2026-07-01T23:30:00.000Z");
    expect(zonedDateString(ms, "Europe/London")).toBe("2026-07-02");
    expect(zonedDateString(ms, "America/New_York")).toBe("2026-07-01");
  });
});
