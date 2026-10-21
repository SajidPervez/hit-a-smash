import { describe, expect, it } from "vitest";
import { computeSkillScores, type SkillInput } from "./skillScore";

const peers = (...scores: number[]) =>
  scores.map((score, i) => ({ raterId: `r${i}`, score }));

describe("computeSkillScores", () => {
  it("pulls a lone peer rating of 5 (no self-rating) toward the club mean", () => {
    const players: SkillInput[] = [
      { id: "target", peerRatings: peers(5) },
      { id: "a", selfRating: 2, peerRatings: [] },
      { id: "b", selfRating: 2, peerRatings: [] },
      { id: "c", selfRating: 2, peerRatings: [] },
    ];
    const { skill } = computeSkillScores(players).get("target")!;
    expect(skill).toBeLessThan(5);
    expect(skill).toBeGreaterThan(2);
    // (5 + K·clubMean) / (1 + K), clubMean = mean(5, 2, 2, 2) = 2.75, K = 1.5
    expect(skill).toBeCloseTo((5 + 1.5 * 2.75) / 2.5, 6);
  });

  it("blends self-rating, peers and the prior with the documented weights", () => {
    const players: SkillInput[] = [
      { id: "p", selfRating: 4, peerRatings: peers(2, 3) },
      { id: "q", selfRating: 3, peerRatings: [] },
    ];
    const clubMean = (3 + 3) / 2; // p: (4+2+3)/3 = 3, q: 3
    expect(computeSkillScores(players).get("p")!.skill).toBeCloseTo(
      (4 + 5 + 1.5 * clubMean) / (1 + 2 + 1.5),
      6,
    );
  });

  it("drops the self term when there is no self-rating", () => {
    const players: SkillInput[] = [
      { id: "p", peerRatings: peers(4, 4) },
      { id: "q", selfRating: 4, peerRatings: [] },
    ];
    expect(computeSkillScores(players).get("p")!.skill).toBeCloseTo(4, 6);
  });

  it("uses a trimmed mean once a player has 5+ peer ratings", () => {
    // One harsh outlier among otherwise consistent ratings.
    const players: SkillInput[] = [
      { id: "p", selfRating: 4, peerRatings: peers(1, 4, 4, 4, 4, 4) },
    ];
    const trimmedSkill = computeSkillScores(players, { K: 0 }).get("p")!.skill;
    const untrimmedSkill = computeSkillScores(players, { K: 0, TRIM_MIN_RATINGS: 99 }).get("p")!.skill;
    expect(trimmedSkill).toBeCloseTo(4, 6);
    expect(untrimmedSkill).toBeCloseTo((4 + 21) / 7, 6);

    // Below 5 ratings nothing is trimmed.
    const few: SkillInput[] = [{ id: "p", selfRating: 4, peerRatings: peers(1, 4, 4, 4) }];
    expect(computeSkillScores(few, { K: 0 }).get("p")!.skill).toBeCloseTo(
      (4 + 13) / 5,
      6,
    );
  });

  it("corrects a harsh rater's bias but skips raters with too few ratings", () => {
    // "harsh" scores everyone one point below the other raters, and is the
    // only rater of "t".
    const others: SkillInput[] = ["x", "y", "z"].map((id) => ({
      id,
      peerRatings: [
        { raterId: "harsh", score: 2 },
        { raterId: "o1", score: 3 },
        { raterId: "o2", score: 3 },
      ],
    }));
    const players: SkillInput[] = [
      ...others,
      { id: "t", peerRatings: [{ raterId: "harsh", score: 2 }] },
    ];
    const corrected = computeSkillScores(players, { K: 0 }).get("t")!;
    const uncorrected = computeSkillScores(players, { K: 0, MIN_RATINGS_FOR_BIAS: 99 }).get("t")!;
    expect(uncorrected.skill).toBeCloseTo(2, 6);
    expect(corrected.skill).toBeCloseTo(3, 6);

    // A rater with fewer than MIN_RATINGS_FOR_BIAS ratings is left alone.
    const rare: SkillInput[] = [
      { id: "x", peerRatings: [{ raterId: "harsh", score: 2 }, { raterId: "o1", score: 4 }] },
    ];
    expect(computeSkillScores(rare, { K: 0 }).get("x")!.skill).toBeCloseTo(3, 6);
  });

  it("lets an admin override win, with full confidence", () => {
    const players: SkillInput[] = [
      { id: "p", selfRating: 1, peerRatings: peers(1, 1), override: 4 },
    ];
    expect(computeSkillScores(players).get("p")).toMatchObject({ skill: 4, confidence: 1 });
  });

  it("gives low confidence for few or conflicting ratings", () => {
    const players: SkillInput[] = [
      { id: "none", selfRating: 3, peerRatings: [] },
      { id: "agree", selfRating: 3, peerRatings: peers(3, 3, 3, 3, 3, 3) },
      { id: "clash", selfRating: 3, peerRatings: peers(1, 5, 1, 5, 1, 5) },
    ];
    const scores = computeSkillScores(players);
    expect(scores.get("none")!.confidence).toBe(0);
    expect(scores.get("agree")!.confidence).toBeGreaterThan(0.6);
    expect(scores.get("clash")!.confidence).toBeLessThan(scores.get("agree")!.confidence);
  });

  it("keeps constants configurable", () => {
    const players: SkillInput[] = [
      { id: "p", selfRating: 5, peerRatings: [] },
      { id: "q", selfRating: 1, peerRatings: [] },
    ];
    expect(computeSkillScores(players, { K: 0 }).get("p")!.skill).toBe(5);
    expect(computeSkillScores(players, { K: 100 }).get("p")!.skill).toBeCloseTo(3, 1);
  });
});
