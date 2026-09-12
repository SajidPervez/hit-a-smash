import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LeaderboardPreview from "./LeaderboardPreview";

function rows(prefix: string, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    membershipId: `${prefix}-${index}`,
    name: `${prefix} ${index + 1}`,
    wins: count - index,
    losses: index,
    winPct: 75,
  }));
}

describe("LeaderboardPreview", () => {
  it("defaults to doubles and shows the top ten records without View all", () => {
    render(
      <LeaderboardPreview
        clubName="Smashville"
        rowsByFormat={{
          SINGLES: rows("Singles", 2),
          DOUBLES: rows("Doubles", 11),
          TEAM: rows("Teams", 2),
        }}
      />,
    );

    expect(screen.getByText("Doubles 1")).toBeInTheDocument();
    expect(screen.getByText("Doubles 10")).toBeInTheDocument();
    expect(screen.queryByText("Doubles 11")).not.toBeInTheDocument();
    expect(screen.queryByText(/view all/i)).not.toBeInTheDocument();
  });

  it("switches format and keeps the empty state explicit", () => {
    render(
      <LeaderboardPreview
        clubName="Smashville"
        rowsByFormat={{
          SINGLES: rows("Singles", 1),
          DOUBLES: [],
          TEAM: [],
        }}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "SINGLES" }));
    expect(screen.getByText("Singles 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "DOUBLES" }));
    expect(screen.getByText("No doubles records yet")).toBeInTheDocument();
  });
});
