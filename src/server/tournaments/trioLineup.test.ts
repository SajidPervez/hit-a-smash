import { describe, expect, it } from "vitest";
import { chooseTrioLineup } from "./trioLineup";

const members: [{ id: string; skill: number }, { id: string; skill: number }, { id: string; skill: number }] = [
  { id: "a", skill: 4 },
  { id: "b", skill: 3 },
  { id: "c", skill: 2 },
];

describe("chooseTrioLineup", () => {
  it("rotates so each member sits out exactly twice over six matches", () => {
    const sitOuts = new Map<string, number>(members.map((m) => [m.id, 0]));
    const seq: string[] = [];
    for (let match = 0; match < 6; match++) {
      const { sitting } = chooseTrioLineup({ members, sitOuts, opponentStrength: 3 });
      seq.push(sitting);
      sitOuts.set(sitting, sitOuts.get(sitting)! + 1);
    }
    expect(seq.filter((id) => id === "a")).toHaveLength(2);
    expect(seq.filter((id) => id === "b")).toHaveLength(2);
    expect(seq.filter((id) => id === "c")).toHaveLength(2);
    // Never the same member two matches in a row.
    seq.slice(1).forEach((id, i) => expect(id).not.toBe(seq[i]));
  });

  it("fields the two with the most sit-outs", () => {
    const { playing, sitting } = chooseTrioLineup({
      members,
      sitOuts: new Map([["a", 2], ["b", 2], ["c", 0]]),
      opponentStrength: null,
    });
    expect(sitting).toBe("c");
    expect([...playing].sort()).toEqual(["a", "b"]);
  });

  it("breaks ties by balance against the opponent", () => {
    const strongOpponent = chooseTrioLineup({
      members,
      sitOuts: new Map(),
      opponentStrength: 3.9,
    });
    const weakOpponent = chooseTrioLineup({
      members,
      sitOuts: new Map(),
      opponentStrength: 2.1,
    });
    // Against a strong opponent field the strongest pair (the weakest sits).
    expect(strongOpponent.sitting).toBe("c");
    expect(weakOpponent.sitting).toBe("a");
  });

  it("is deterministic when everything ties", () => {
    const equal = members.map((m) => ({ ...m, skill: 3 })) as typeof members;
    const a = chooseTrioLineup({ members: equal, sitOuts: new Map(), opponentStrength: 3 });
    const b = chooseTrioLineup({ members: equal, sitOuts: new Map(), opponentStrength: 3 });
    expect(b).toEqual(a);
    expect(a.sitting).toBe("a");
  });
});
