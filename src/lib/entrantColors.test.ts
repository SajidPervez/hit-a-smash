import { describe, expect, it } from "vitest";
import { formatEntrantLabel } from "./entrantColors";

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
