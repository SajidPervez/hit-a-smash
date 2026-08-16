import { describe, it, expect } from "vitest";
import { isValidBadmintonScore } from "./scoreValidation";

describe("isValidBadmintonScore", () => {
  it("accepts a normal win to 21 with the loser at 19 or below", () => {
    expect(isValidBadmintonScore(21, 19)).toBe(true);
    expect(isValidBadmintonScore(21, 0)).toBe(true);
    expect(isValidBadmintonScore(21, 15)).toBe(true);
  });

  it("rejects 21 when the loser has 20 (deuce isn't reachable at 21)", () => {
    expect(isValidBadmintonScore(21, 20)).toBe(false);
  });

  it("accepts a deuce win by exactly 2 once the loser has reached 20", () => {
    expect(isValidBadmintonScore(22, 20)).toBe(true);
    expect(isValidBadmintonScore(23, 21)).toBe(true);
    expect(isValidBadmintonScore(24, 22)).toBe(true);
    expect(isValidBadmintonScore(29, 27)).toBe(true);
  });

  it("rejects a deuce score that doesn't lead by exactly 2", () => {
    expect(isValidBadmintonScore(23, 20)).toBe(false);
    expect(isValidBadmintonScore(25, 20)).toBe(false);
  });

  it("accepts the 30-point cap winning by only 1", () => {
    expect(isValidBadmintonScore(30, 29)).toBe(true);
  });

  it("rejects anything above the 30-point cap, and 30 with the wrong loser score", () => {
    expect(isValidBadmintonScore(31, 29)).toBe(false);
    expect(isValidBadmintonScore(30, 25)).toBe(false);
    expect(isValidBadmintonScore(30, 28)).toBe(false);
  });

  it("rejects equal or backwards scores", () => {
    expect(isValidBadmintonScore(21, 21)).toBe(false);
    expect(isValidBadmintonScore(15, 21)).toBe(false);
  });

  it("rejects low scores that aren't a real finished game", () => {
    expect(isValidBadmintonScore(1, 0)).toBe(false);
    expect(isValidBadmintonScore(5, 3)).toBe(false);
  });
});
