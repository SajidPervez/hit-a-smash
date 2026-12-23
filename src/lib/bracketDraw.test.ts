import { describe, expect, it } from "vitest";
import {
  buildBracket,
  buildShareQuery,
  DEFAULT_STATE,
  MAX_ENTRIES,
  parseEntries,
  parseShareParams,
  seedEntries,
  type Entry,
} from "./bracketDraw";

const names = (n: number): Entry[] =>
  Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, skill: null }));

describe("parseEntries", () => {
  it("reads one entry per line, skipping blanks, with an optional level per player", () => {
    const { entries, error } = parseEntries(
      "Ana #2 / Ben #4\n\n  Cy  \r\nDi #1\nEd / Flo",
    );
    expect(error).toBeNull();
    expect(entries).toEqual([
      { name: "Ana / Ben", skill: 3 },
      { name: "Cy", skill: null },
      { name: "Di", skill: 1 },
      { name: "Ed / Flo", skill: null },
    ]);
  });

  it("averages every player's level, for pairs and for teams", () => {
    expect(parseEntries("Ana #2 / Ben #5").entries[0].skill).toBe(3.5);
    expect(parseEntries("Ana #5 / Ben #1 / Cy #3").entries[0]).toEqual({
      name: "Ana / Ben / Cy",
      skill: 3,
    });
  });

  it("asks for a level on every player, or none", () => {
    for (const line of ["Ana / Ben #4", "Ana #4 / Ben", "Ana #2 / Ben #4 / Cy"]) {
      expect(parseEntries(line).error, line).toMatch(/Give every player a level, or none/);
    }
  });

  it("keeps a # number outside 1-5 as part of the name", () => {
    expect(parseEntries("Court #10\nTeam #7\nAna #0").entries).toEqual([
      { name: "Court #10", skill: null },
      { name: "Team #7", skill: null },
      { name: "Ana #0", skill: null },
    ]);
    expect(parseEntries("Court #10 / Court #11").entries).toEqual([
      { name: "Court #10 / Court #11", skill: null },
    ]);
  });

  it("rejects an empty side of a slash", () => {
    expect(parseEntries("Ana /").error).toMatch(/both sides/);
    expect(parseEntries("/ Ben").error).toMatch(/both sides/);
  });

  it("rejects a skill with no name, an over-long name and too many entries", () => {
    expect(parseEntries("#3").error).toMatch(/name/);
    expect(parseEntries("x".repeat(61)).error).toMatch(/60 characters/);
    const many = Array.from({ length: MAX_ENTRIES + 1 }, (_, i) => `P${i}`).join("\n");
    expect(parseEntries(many).error).toMatch(/up to 64/);
  });

  it("strips control characters", () => {
    expect(parseEntries("An\u0007a").entries[0].name).toBe("An a");
  });
});

describe("seedEntries", () => {
  const entries = names(8);

  it("keeps the typed order when listed", () => {
    expect(seedEntries(entries, "listed", 5).map((e) => e.name)).toEqual(
      entries.map((e) => e.name),
    );
  });

  it("shuffles reproducibly from the seed, and differently for another seed", () => {
    const a = seedEntries(entries, "shuffle", 7).map((e) => e.name);
    expect(seedEntries(entries, "shuffle", 7).map((e) => e.name)).toEqual(a);
    expect(seedEntries(entries, "shuffle", 8).map((e) => e.name)).not.toEqual(a);
    expect([...a].sort()).toEqual(entries.map((e) => e.name).sort());
  });

  it("seeds a pair by the average of its players, not by its best player", () => {
    const { entries } = parseEntries("Star #5 / Novice #1\nSteady #3 / Steady2 #3\nLow #1 / Low2 #2");
    const out = seedEntries(entries, "skill", 9).map((e) => e.name);
    // averages: 3, 3 and 1.5; the pair with a 5 does not outrank a steady 3 / 3
    expect(out[2]).toBe("Low / Low2");
    expect(out.slice(0, 2).sort()).toEqual(["Star / Novice", "Steady / Steady2"]);
  });

  it("seeds by skill, highest first, unrated last, ties shuffled", () => {
    const rated: Entry[] = [
      { name: "low", skill: 1 },
      { name: "none", skill: null },
      { name: "top-a", skill: 5 },
      { name: "top-b", skill: 5 },
      { name: "mid", skill: 3 },
    ];
    const out = seedEntries(rated, "skill", 3).map((e) => e.name);
    expect(out.slice(0, 2).sort()).toEqual(["top-a", "top-b"]);
    expect(out.slice(2)).toEqual(["mid", "low", "none"]);
  });
});

describe("buildBracket", () => {
  it("makes a single final for 2 entries", () => {
    const b = buildBracket(names(2));
    expect(b.rounds.map((r) => r.label)).toEqual(["Final"]);
    expect(b.byes).toBe(0);
  });

  it("pairs 8 entries 1v8, 4v5, 2v7, 3v6 with no byes", () => {
    const b = buildBracket(names(8));
    expect(b.byes).toBe(0);
    expect(b.rounds.map((r) => r.label)).toEqual(["Quarterfinal", "Semifinal", "Final"]);
    const firstRound = b.rounds[0].matches.map((m) =>
      m.slots.map((s) => (s.kind === "player" ? s.seed : 0)),
    );
    expect(firstRound).toEqual([[1, 8], [4, 5], [2, 7], [3, 6]]);
  });

  it("gives the top seeds the byes and places them in round 2", () => {
    const b = buildBracket(names(11)); // 16-draw, 5 byes: seeds 1-5
    expect(b.size).toBe(16);
    expect(b.byes).toBe(5);
    const byeMatches = b.rounds[0].matches.filter((m) =>
      m.slots.some((s) => s.kind === "bye"),
    );
    expect(byeMatches).toHaveLength(5);
    const seedsWithBye = byeMatches.map((m) => {
      const p = m.slots.find((s) => s.kind === "player");
      return p && p.kind === "player" ? p.seed : -1;
    });
    expect(seedsWithBye.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    // Each bye winner is already named in round 2.
    const known = b.rounds[1].matches
      .flatMap((m) => m.slots)
      .filter((s) => s.kind === "player");
    expect(known).toHaveLength(5);
  });

  it("never matches two byes together, for every size from 2 to 64", () => {
    for (let n = 2; n <= 64; n++) {
      const b = buildBracket(names(n));
      for (const m of b.rounds[0].matches) {
        expect(m.slots.filter((s) => s.kind === "bye").length).toBeLessThanOrEqual(1);
      }
      expect(b.rounds.at(-1)?.label).toBe("Final");
      const players = b.rounds[0].matches
        .flatMap((m) => m.slots)
        .filter((s) => s.kind === "player");
      expect(players).toHaveLength(n);
    }
  });

  it("rejects fewer than 2 or more than 64 entries", () => {
    expect(() => buildBracket(names(1))).toThrow(RangeError);
    expect(() => buildBracket(names(65))).toThrow(RangeError);
  });
});

describe("share links", () => {
  it("round-trips a draw through the query string", () => {
    const state = {
      title: "Club night",
      text: "Ana #2 / Ben #4\nCy / Di",
      mode: "shuffle" as const,
      seed: 4242,
      format: "groups" as const,
      groupCount: 3,
      advance: 1,
      groupBestOf: 3 as const,
      earlyBestOf: 1 as const,
      lateBestOf: 3 as const,
    };
    const q = new URLSearchParams(buildShareQuery(state));
    const back = parseShareParams(Object.fromEntries(q));
    expect(back).toEqual(state);
  });

  it("falls back to defaults for invalid or oversized fields", () => {
    const back = parseShareParams({
      t: "x".repeat(200),
      n: "y".repeat(7000),
      m: "evil",
      s: "-1",
    });
    expect(back).toEqual(DEFAULT_STATE);
  });

  it("keeps group settings out of a knockout link", () => {
    const q = buildShareQuery({ ...DEFAULT_STATE, groupCount: 4, groupBestOf: 3 });
    expect(q).not.toMatch(/(^|&)(g|a|gb)=/);
    expect(q).toContain("f=knockout");
  });

  it("rejects out-of-range group settings", () => {
    const back = parseShareParams({ f: "groups", g: "9", a: "3", gb: "2", kb: "x", sb: "3" });
    expect(back.format).toBe("groups");
    expect(back.groupCount).toBeNull();
    expect(back.advance).toBe(DEFAULT_STATE.advance);
    expect(back.groupBestOf).toBe(1);
    expect(back.earlyBestOf).toBe(1);
    expect(back.lateBestOf).toBe(3);
  });

  it("omits the shuffle seed when the order is listed", () => {
    expect(buildShareQuery({ ...DEFAULT_STATE })).not.toContain("s=");
  });
});
