import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import BracketBoard from "./BracketBoard";

describe("BracketBoard", () => {
  it("renders rounds, scores, winners, and pending matches", () => {
    render(
      <BracketBoard
        rounds={[
          {
            round: 1,
            label: "Semifinal",
            matches: [
              {
                id: "match-1",
                entrantAName: "Ana",
                entrantBName: "Ben",
                scoreA: 21,
                scoreB: 15,
                winnerName: "Ana",
              },
            ],
          },
          {
            round: 2,
            label: "Final",
            matches: [
              {
                id: "match-2",
                entrantAName: "Ana",
                entrantBName: "Cara",
                scoreA: null,
                scoreB: null,
                winnerName: null,
              },
            ],
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "Semifinal" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Final" })).toBeInTheDocument();
    expect(screen.getByText("Ana advances")).toBeInTheDocument();
    expect(screen.getByText("Awaiting result")).toBeInTheDocument();
    expect(screen.getAllByText("21")).toHaveLength(1);
  });

  it("renders a useful empty state before bracket generation", () => {
    render(<BracketBoard rounds={[]} />);

    expect(screen.getByText("Bracket not generated yet")).toBeInTheDocument();
  });
});
