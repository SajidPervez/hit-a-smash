import { describe, expect, it } from "vitest";
import { byPlayRank } from "./playOrder";

const m = (id: string, playRank: number | null) => ({ id, playRank });

describe("byPlayRank", () => {
  it("leaves the default order alone when nothing is ranked", () => {
    expect(byPlayRank([m("a", null), m("b", null), m("c", null)]).map((x) => x.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("puts ranked matches ahead of unranked ones, lowest rank first", () => {
    const ordered = byPlayRank([m("a", null), m("b", 5), m("c", 2), m("d", null)]);
    expect(ordered.map((x) => x.id)).toEqual(["c", "b", "a", "d"]);
  });

  it("keeps unranked matches in the order they arrived", () => {
    const ordered = byPlayRank([m("late-round", null), m("early-round", null), m("moved", 0)]);
    expect(ordered.map((x) => x.id)).toEqual(["moved", "late-round", "early-round"]);
  });

  it("does not change the list it is given", () => {
    const input = [m("a", null), m("b", 0)];
    byPlayRank(input);
    expect(input.map((x) => x.id)).toEqual(["a", "b"]);
  });
});
