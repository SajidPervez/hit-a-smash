import { describe, expect, it } from "vitest";
import { getSafeNextPath } from "./safeNavigation";

describe("getSafeNextPath", () => {
  it.each([["/clubs/abc"], ["/"]])("allows internal path %s", (next) => {
    expect(getSafeNextPath(next)).toBe(next);
  });

  it.each([
    ["https://evil.example"],
    ["//evil.example"],
    [""],
    ["javascript:alert(1)"],
    ["/\\evil.example"],
    [undefined],
    [null],
  ])("normalizes rejected next value %s", (next) => {
    expect(getSafeNextPath(next)).toBe("/");
  });
});
