import { describe, expect, it } from "vitest";
import { formatDisplayName } from "./displayName";

describe("formatDisplayName", () => {
  it("title-cases all-lowercase names from social profiles", () => {
    expect(formatDisplayName("sp guzara")).toBe("Sp Guzara");
  });

  it("title-cases ALL-CAPS names", () => {
    expect(formatDisplayName("ANA")).toBe("Ana");
    expect(formatDisplayName("SP GUZARA")).toBe("Sp Guzara");
  });

  it("leaves mixed-case names untouched", () => {
    expect(formatDisplayName("McDonald")).toBe("McDonald");
    expect(formatDisplayName("jean-LUC picard")).toBe("jean-LUC picard");
  });

  it("handles hyphenated and multi-word lowercase names", () => {
    expect(formatDisplayName("jean-pierre")).toBe("Jean-Pierre");
    expect(formatDisplayName("ana maria silva")).toBe("Ana Maria Silva");
  });

  it("collapses stray whitespace", () => {
    expect(formatDisplayName("  ana   maria  ")).toBe("Ana Maria");
  });

  it("falls back gracefully for empty or non-letter names", () => {
    expect(formatDisplayName("")).toBe("Player");
    expect(formatDisplayName("   ")).toBe("Player");
    expect(formatDisplayName("123 ??")).toBe("123 ??");
  });
});