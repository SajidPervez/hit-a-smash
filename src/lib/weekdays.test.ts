import { describe, expect, it } from "vitest";
import {
  addDays,
  describeWeekdays,
  nextMatchingDate,
  parseWeekdays,
  serializeWeekdays,
  weekdayOfDate,
} from "./weekdays";

describe("weekdayOfDate / addDays", () => {
  it("knows the weekday of a calendar date (0 = Sunday)", () => {
    expect(weekdayOfDate("2026-11-04")).toBe(3); // a Wednesday
    expect(weekdayOfDate("2026-11-08")).toBe(0);
  });

  it("does calendar arithmetic across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("nextMatchingDate", () => {
  it("is the next day when every day is allowed", () => {
    expect(nextMatchingDate("2026-11-04", null)).toBe("2026-11-05");
    expect(nextMatchingDate("2026-11-04", [])).toBe("2026-11-05");
  });

  it("is the same weekday a week later for a Wednesday-only club", () => {
    expect(nextMatchingDate("2026-11-04", [3])).toBe("2026-11-11");
    expect(nextMatchingDate("2026-11-11", [3])).toBe("2026-11-18");
  });

  it("alternates between several weekdays", () => {
    // Wed and Sat: Wed 4th -> Sat 7th -> Wed 11th -> Sat 14th.
    expect(nextMatchingDate("2026-11-04", [3, 6])).toBe("2026-11-07");
    expect(nextMatchingDate("2026-11-07", [3, 6])).toBe("2026-11-11");
    expect(nextMatchingDate("2026-11-11", [3, 6])).toBe("2026-11-14");
  });

  it("finds the next allowed day even when the starting date isn't one", () => {
    // Saturday 7th, Wednesdays only -> Wednesday 11th.
    expect(nextMatchingDate("2026-11-07", [3])).toBe("2026-11-11");
  });
});

describe("parseWeekdays / serializeWeekdays", () => {
  it("round-trips a list, sorted and without duplicates", () => {
    expect(parseWeekdays("3,6")).toEqual([3, 6]);
    expect(serializeWeekdays([6, 3, 3])).toBe("3,6");
  });

  it("treats nothing, junk, or all seven days as every day (null)", () => {
    expect(parseWeekdays(null)).toBeNull();
    expect(parseWeekdays("")).toBeNull();
    expect(parseWeekdays("x,9")).toBeNull();
    expect(parseWeekdays("0,1,2,3,4,5,6")).toBeNull();
    expect(serializeWeekdays(null)).toBeNull();
    expect(serializeWeekdays([])).toBeNull();
    expect(serializeWeekdays([0, 1, 2, 3, 4, 5, 6])).toBeNull();
  });

  it("drops out-of-range entries but keeps the valid ones", () => {
    expect(parseWeekdays("3,9,-1")).toEqual([3]);
  });
});

describe("describeWeekdays", () => {
  it("reads naturally", () => {
    expect(describeWeekdays([3])).toBe("Wednesdays");
    expect(describeWeekdays([6, 3])).toBe("Wednesdays and Saturdays");
    expect(describeWeekdays([1, 3, 5])).toBe("Mondays, Wednesdays and Fridays");
    expect(describeWeekdays(null)).toBe("every day");
  });
});
