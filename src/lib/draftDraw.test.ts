import { describe, expect, it } from "vitest";
import {
  currentDraftDraw,
  isDraftCurrent,
  parseDraftDraw,
  serializeDraftDraw,
} from "./draftDraw";

const draft = {
  groups: [
    ["a", "b"],
    ["c", "d"],
  ],
  reserveMembershipId: "e",
  oddPlayerStrategy: "RESERVE",
};

describe("draftDraw", () => {
  it("round-trips through JSON text", () => {
    expect(parseDraftDraw(serializeDraftDraw(draft))).toEqual(draft);
  });

  it("treats missing or malformed text as no draft", () => {
    expect(parseDraftDraw(null)).toBeNull();
    expect(parseDraftDraw("")).toBeNull();
    expect(parseDraftDraw("not json")).toBeNull();
    expect(parseDraftDraw(JSON.stringify({ groups: "x" }))).toBeNull();
  });

  it("is current only when it covers exactly the enrolled members", () => {
    expect(isDraftCurrent(draft, ["e", "d", "c", "b", "a"])).toBe(true);
    // Someone left.
    expect(isDraftCurrent(draft, ["a", "b", "c", "d"])).toBe(false);
    // Someone joined.
    expect(isDraftCurrent(draft, ["a", "b", "c", "d", "e", "f"])).toBe(false);
    // Same count, different person.
    expect(isDraftCurrent(draft, ["a", "b", "c", "d", "z"])).toBe(false);
  });

  it("hides a stale draft", () => {
    const raw = serializeDraftDraw(draft);
    expect(currentDraftDraw(raw, ["a", "b", "c", "d", "e"])).toEqual(draft);
    expect(currentDraftDraw(raw, ["a", "b", "c", "d"])).toBeNull();
  });
});
