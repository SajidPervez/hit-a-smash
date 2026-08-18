import { describe, it, expect } from "vitest";
import { seedKnockoutBracket, InvalidBracketSizeError } from "./knockoutSeeding";

describe("seedKnockoutBracket", () => {
  it("seeds a 4-team bracket as 1v4, 2v3", () => {
    const ranked = ["seed1", "seed2", "seed3", "seed4"];
    expect(seedKnockoutBracket(ranked)).toEqual([
      ["seed1", "seed4"],
      ["seed2", "seed3"],
    ]);
  });

  it("seeds an 8-team bracket exactly per the spec's example: 1v8, 4v5, 2v7, 3v6", () => {
    const ranked = Array.from({ length: 8 }, (_, i) => `seed${i + 1}`);
    expect(seedKnockoutBracket(ranked)).toEqual([
      ["seed1", "seed8"],
      ["seed4", "seed5"],
      ["seed2", "seed7"],
      ["seed3", "seed6"],
    ]);
  });

  it("generalizes to a 16-team bracket via the same recursive rule verified at N=8", () => {
    // Not a fixed external table -- this is the direct continuation of the
    // exact recursive halving rule that produces the spec's verified 8-team
    // order (1v8, 4v5, 2v7, 3v6), one level deeper.
    const ranked = Array.from({ length: 16 }, (_, i) => `seed${i + 1}`);
    const pairs = seedKnockoutBracket(ranked);
    const asNumbers = pairs.map(
      ([a, b]) => [Number(a.replace("seed", "")), Number(b.replace("seed", ""))] as const,
    );
    expect(asNumbers).toEqual([
      [1, 16],
      [8, 9],
      [4, 13],
      [5, 12],
      [2, 15],
      [7, 10],
      [3, 14],
      [6, 11],
    ]);
  });

  it("rejects a bracket size that isn't a power of 2", () => {
    expect(() => seedKnockoutBracket(["a", "b", "c"])).toThrow(
      InvalidBracketSizeError,
    );
    expect(() => seedKnockoutBracket(["a", "b", "c", "d", "e", "f"])).toThrow(
      InvalidBracketSizeError,
    );
  });

  it("never re-pairs the top 2 seeds before the final (they land in opposite halves)", () => {
    const ranked = Array.from({ length: 16 }, (_, i) => `seed${i + 1}`);
    const pairs = seedKnockoutBracket(ranked);
    const seed1Index = pairs.findIndex((p) => p.includes("seed1"));
    const seed2Index = pairs.findIndex((p) => p.includes("seed2"));
    // Opposite halves of an 8-pair bracket: indices 0-3 vs 4-7.
    expect(seed1Index < 4).toBe(true);
    expect(seed2Index >= 4).toBe(true);
  });
});
