import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import HowToRunABadmintonTournamentPage, { metadata } from "./page";
import { generateRoundRobinSchedule } from "@/lib/roundRobinSchedule";

describe("/how-to-run-a-badminton-tournament", () => {
  it("has search-ready metadata within the length limits", () => {
    expect(metadata.title).toBe(
      "How to Run a Badminton Tournament: Club Guide | HITASMASH",
    );
    expect(String(metadata.title).length).toBeLessThanOrEqual(60);
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates?.canonical).toBe(
      "/how-to-run-a-badminton-tournament",
    );
  });

  it("has one H1 and the eight steps from the plan, each reachable from the contents", () => {
    render(<HowToRunABadmintonTournamentPage />);

    expect(
      screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent),
    ).toEqual(["How to run a badminton tournament at your club"]);

    const contents = screen.getByRole("navigation", { name: "On this page" });
    const links = within(contents).getAllByRole("link");
    expect(links).toHaveLength(8);
    for (const a of links) {
      const id = a.getAttribute("href")!.slice(1);
      expect(document.getElementById(id)).not.toBeNull();
    }
  });

  it("keeps its worked numbers in line with the app's real schedule", () => {
    // 16 players in doubles = 8 pairs; top 4 into the knockout.
    const rounds = generateRoundRobinSchedule(
      Array.from({ length: 8 }, (_, i) => String(i)),
    );
    const groupMatches = rounds.reduce(
      (n, r) => n + r.pairings.filter((p) => p.entrantBId !== null).length,
      0,
    );
    expect(groupMatches).toBe(28);
    expect(rounds).toHaveLength(7);
    // 28 group + 2 semifinals + 1 final; 7 rounds of 4 on 4 courts + 2 slots.
    const totalMatches = groupMatches + 2 + 1;
    const slots = rounds.length + 2;

    render(<HowToRunABadmintonTournamentPage />);
    expect(
      screen.getAllByText(
        new RegExp(`${totalMatches} matches, which fill ${slots} slots on 4 courts`),
      ).length,
    ).toBeGreaterThan(0);
  });

  it("offers a printable checklist that stays visible when printing", () => {
    render(<HowToRunABadmintonTournamentPage />);

    expect(
      screen.getByRole("button", { name: "Print the checklist" }),
    ).toBeInTheDocument();
    const checklist = screen
      .getByRole("heading", { level: 3, name: "Club badminton tournament checklist" })
      .closest("section")!;
    expect(checklist.className).not.toContain("print:hidden");
    expect(within(checklist).getAllByRole("listitem").length).toBeGreaterThan(10);
  });

  it("links on to the round robin page, the bracket generator and sign-up", () => {
    render(<HowToRunABadmintonTournamentPage />);

    expect(
      screen.getByRole("link", { name: "round robin plus knockout guide" }),
    ).toHaveAttribute("href", "/round-robin-knockout");
    expect(
      screen.getAllByRole("link", { name: /bracket generator/ })[0],
    ).toHaveAttribute("href", "/badminton-bracket-generator");
    expect(
      screen.getByRole("link", { name: "Create a free account" }),
    ).toHaveAttribute("href", "/signup");
  });

  it("answers whether it is an alternative to tournamentsoftware.com, and when to stay with it", () => {
    render(<HowToRunABadmintonTournamentPage />);

    const question = screen.getByRole("heading", {
      level: 3,
      name: "Is this an alternative to tournamentsoftware.com?",
    });
    const answer = question.nextElementSibling!;
    expect(answer).toHaveTextContent(/club nights/);
    expect(answer).toHaveTextContent(/sanctioned by a federation/);
    expect(answer).toHaveTextContent(/not a sanctioning or ranking system/);
  });
});
