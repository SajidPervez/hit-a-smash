import { describe, expect, it } from "vitest";
import { entrantTextColor, formatEntrantLabel } from "./entrantColors";

describe("entrantTextColor", () => {
  it("is the colour itself when the theme sets no mix (dark), and a mix toward the theme's base when it does (light)", () => {
    const css = entrantTextColor("#f2b705");

    // Both variables carry a fallback, so an unset theme leaves #f2b705 mixed with itself.
    expect(css).toBe(
      "color-mix(in oklab, #f2b705 var(--entrant-text-strength, 100%), var(--entrant-text-base, #f2b705))",
    );
  });
});

describe("formatEntrantLabel: stray spaces in stored names", () => {
  it("trims names, so a trailing space doesn't show up in a label", () => {
    expect(
      formatEntrantLabel([
        { name: "Misbah Sabir ", skillLevel: null },
        { name: " Waqas Sarwar", skillLevel: 3 },
      ]),
    ).toBe("Misbah Sabir & Waqas Sarwar (3.0)");
    expect(formatEntrantLabel([{ name: "Misbah Sabir ", skillLevel: null }], "Thunder")).toBe(
      "Thunder (Misbah Sabir)",
    );
  });
});

describe("formatEntrantLabel", () => {
  const members = [
    { name: "Imran Arshad", skillLevel: 4 },
    { name: "Faisal Altaf", skillLevel: 3 },
  ];

  it("lists the players with their skills when the team has no name", () => {
    expect(formatEntrantLabel(members)).toBe("Imran Arshad (4.0) & Faisal Altaf (3.0)");
    expect(formatEntrantLabel(members, null)).toBe("Imran Arshad (4.0) & Faisal Altaf (3.0)");
    expect(formatEntrantLabel(members, "")).toBe("Imran Arshad (4.0) & Faisal Altaf (3.0)");
  });

  it("puts the team name first and the players, without skills, in brackets", () => {
    expect(formatEntrantLabel(members, "Net Ninjas")).toBe(
      "Net Ninjas (Imran Arshad & Faisal Altaf)",
    );
  });

  it("handles a trio", () => {
    expect(
      formatEntrantLabel([{ name: "A" }, { name: "B" }, { name: "C" }], "Three"),
    ).toBe("Three (A & B & C)");
  });
});
