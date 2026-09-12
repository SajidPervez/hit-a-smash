import { describe, expect, it } from "vitest";
import {
  getKnockoutCutoffs,
  getMaximumEntrants,
  getPreferredKnockoutCutoff,
  getRequiredMembersForCutoff,
} from "./tournamentCapacity";

describe("tournament capacity", () => {
  it("calculates maximum entrants for each tournament format", () => {
    expect(getMaximumEntrants(10, "SINGLES")).toBe(10);
    expect(getMaximumEntrants(10, "DOUBLES")).toBe(5);
    expect(getMaximumEntrants(10, "TEAM", 3)).toBe(3);
  });

  it("offers only cutoffs that the active roster can support", () => {
    expect(getKnockoutCutoffs(3)).toEqual([2]);
    expect(getKnockoutCutoffs(8)).toEqual([2, 4, 8]);
    expect(getPreferredKnockoutCutoff(3)).toBe(2);
    expect(getPreferredKnockoutCutoff(8)).toBe(4);
  });

  it("calculates the enrollment required for a cutoff", () => {
    expect(getRequiredMembersForCutoff(4, "SINGLES")).toBe(4);
    expect(getRequiredMembersForCutoff(4, "DOUBLES")).toBe(8);
    expect(getRequiredMembersForCutoff(4, "TEAM", 3)).toBe(12);
  });
});
