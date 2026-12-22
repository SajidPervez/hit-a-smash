import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import RoundRobinKnockoutPage, { metadata } from "./page";

describe("/round-robin-knockout", () => {
  it("has search-ready metadata within the length limits", () => {
    expect(metadata.title).toBe(
      "Round Robin + Knockout Badminton Tournaments | HITASMASH",
    );
    expect(String(metadata.title).length).toBeLessThanOrEqual(60);
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates?.canonical).toBe("/round-robin-knockout");
  });

  it("has one H1 and the sections the plan calls for", () => {
    render(<RoundRobinKnockoutPage />);

    expect(
      screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
    ).toEqual(["Round robin, then a knockout bracket"]);
    for (const name of [
      "How the group stage works",
      "Standings and tiebreakers",
      "Who goes through to the knockout",
      "Single game or best of 3",
      "Forfeits and score corrections",
      "Worked example: 16 players on 4 courts",
      "Start a tournament",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
  });

  it("states the tiebreakers in the order the app applies them", () => {
    render(<RoundRobinKnockoutPage />);

    const items = within(
      screen.getByRole("heading", { name: "Standings and tiebreakers" }).closest("section")!,
    ).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Two entrants level:.*match between them/),
      expect.stringMatching(/^Three or more level:.*point ratio/),
      expect.stringMatching(/^Still exactly level:.*coin toss/),
    ]);
  });

  it("works the example from the real schedule: 28 group matches, 31 in all, 9 slots", () => {
    render(<RoundRobinKnockoutPage />);

    const table = screen.getByRole("table");
    expect(within(table).getByText("28 (7 rounds of 4)")).toBeInTheDocument();
    const total = within(table).getByRole("row", { name: /Total/ });
    expect(total).toHaveTextContent("31");
    expect(total).toHaveTextContent("9");
  });

  it("links to sign up and to the free bracket generator", () => {
    render(<RoundRobinKnockoutPage />);

    expect(
      screen.getByRole("link", { name: "Create a free account" }),
    ).toHaveAttribute("href", "/signup");
    expect(
      screen.getByRole("link", { name: "Try the free bracket generator" }),
    ).toHaveAttribute("href", "/badminton-bracket-generator");
  });
});
