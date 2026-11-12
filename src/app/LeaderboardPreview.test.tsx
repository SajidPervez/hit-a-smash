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
  it("pages through every member ten at a time with continuing ranks", () => {
    render(
      <LeaderboardPreview
        clubName="Smashville"
        rowsByFormat={{ SINGLES: rows("Singles", 23), DOUBLES: [], TEAM: [] }}
      />,
    );

    expect(screen.getByText("1–10 OF 23")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /previous/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText("11–20 OF 23")).toBeInTheDocument();
    expect(screen.getByText("Singles 11")).toBeInTheDocument();
    expect(screen.queryByText("Singles 10")).not.toBeInTheDocument();
    expect(
      screen.getByText("Singles 11").closest("tr")?.firstElementChild,
    ).toHaveTextContent("11");

    fireEvent.click(screen.getByRole("button", { name: /next/i }));
    expect(screen.getByText("21–23 OF 23")).toBeInTheDocument();
    expect(screen.getByText("Singles 23")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();

    // Changing format starts again from the first page.
    fireEvent.click(screen.getByRole("button", { name: "DOUBLES" }));
    fireEvent.click(screen.getByRole("button", { name: "SINGLES" }));
    expect(screen.getByText("1–10 OF 23")).toBeInTheDocument();
  });

  it("defaults to the first format that has records and shows ten per page", () => {
    render(
      <LeaderboardPreview
        clubName="Smashville"
        rowsByFormat={{
          SINGLES: rows("Singles", 11),
          DOUBLES: rows("Doubles", 5),
          TEAM: rows("Teams", 2),
        }}
      />,
    );

    // Singles is populated and first in order, so it wins the default.
    expect(screen.getByText("Singles 1")).toBeInTheDocument();
    expect(screen.getByText("Singles 10")).toBeInTheDocument();
    expect(screen.queryByText("Singles 11")).not.toBeInTheDocument();
    expect(screen.queryByText("Doubles 1")).not.toBeInTheDocument();
  });

  it("falls back to singles when no format has records, with a record CTA", () => {
    render(
      <LeaderboardPreview
        clubName="Smashville"
        rowsByFormat={{
          SINGLES: [],
          DOUBLES: [],
          TEAM: [],
        }}
      />,
    );

    expect(screen.getByText("No singles records yet")).toBeInTheDocument();
    // Base UI renders the Button-as-Link with role="button" + href (same
    // pattern as the matches page), so query by button role.
    const cta = screen.getByRole("button", { name: /record a match/i });
    expect(cta).toHaveAttribute("href", "/matches");

    fireEvent.click(screen.getByRole("button", { name: "DOUBLES" }));
    expect(screen.getByText("No doubles records yet")).toBeInTheDocument();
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

    expect(screen.getByText("Singles 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "DOUBLES" }));
    expect(screen.getByText("No doubles records yet")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "SINGLES" }));
    expect(screen.getByText("Singles 1")).toBeInTheDocument();
  });
});
