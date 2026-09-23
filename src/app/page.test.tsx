import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  listTournamentsForClub: vi.fn(),
  getClubLeaderboard: vi.fn(),
  getClubActivitySummary: vi.fn(),
}));
const {
  getCurrentUserFromCookies,
  listClubsForUser,
  listTournamentsForClub,
  getClubLeaderboard,
  getClubActivitySummary,
} = mocks;

vi.mock("@/server/auth/serverSession", () => ({
  getCurrentUserFromCookies: mocks.getCurrentUserFromCookies,
}));
vi.mock("@/server/membership/membershipService", () => ({
  listClubsForUser: mocks.listClubsForUser,
}));
vi.mock("@/server/tournaments/tournamentService", () => ({
  listTournamentsForClub: mocks.listTournamentsForClub,
}));
vi.mock("@/server/leaderboard/leaderboardService", () => ({
  getClubLeaderboard: mocks.getClubLeaderboard,
}));
vi.mock("@/server/activity/activityService", () => ({
  getClubActivitySummary: mocks.getClubActivitySummary,
}));
vi.mock("./login/LoginForm", () => ({ default: () => <div>Login</div> }));
describe("Home dashboard", () => {
  beforeEach(() => {
    getCurrentUserFromCookies.mockResolvedValue({
      id: "user-1",
      name: "Ana",
      activeClubId: "club-1",
    });
    listClubsForUser.mockResolvedValue([
      {
        id: "club-1",
        name: "Smashville",
        skillLevel: 3,
      },
    ]);
    listTournamentsForClub.mockResolvedValue([]);
    getClubLeaderboard.mockResolvedValue([]);
    getClubActivitySummary.mockResolvedValue({
      hasFreshActivity: false,
      newCount: 0,
      matchResults: 0,
      tournamentUpdates: 0,
      milestones: 0,
    });
  });

  it("shows explicit empty states for a club without activity", async () => {
    render(await Home());

    // The leaderboard defaults to the first format with records; with no
    // scores at all it falls back to singles and says so explicitly.
    expect(screen.getByText("No singles records yet")).toBeInTheDocument();
    expect(screen.getByText("No tournaments yet")).toBeInTheDocument();
    // A single club is already named in the hero — no YOUR CLUBS card.
    expect(screen.queryByText(/YOUR CLUBS/i)).not.toBeInTheDocument();
    // Without an admin role the empty state stays read-only.
    expect(
      screen.queryByRole("button", { name: "Create tournament" }),
    ).not.toBeInTheDocument();
  });

  it("shows YOUR CLUBS only when the member has multiple clubs", async () => {
    listClubsForUser.mockResolvedValue([
      { id: "club-1", name: "Smashville", skillLevel: 3, role: "ADMIN", status: "ACTIVE" },
      { id: "club-2", name: "Dropshot", skillLevel: null, role: "MEMBER", status: "ACTIVE" },
    ]);
    render(await Home());

    expect(screen.getByText("YOUR CLUBS (2)")).toBeInTheDocument();
    expect(screen.getByText("Dropshot")).toBeInTheDocument();
  });

  it("orders the match center ahead of activity and the leaderboard", async () => {
    const { container } = render(await Home());

    const sections = [
      "MATCH CENTER",
      "CLUB ACTIVITY",
      "ALL-TIME",
    ].map((label) =>
      Array.from(container.querySelectorAll("span")).find(
        (el) =>
          el.textContent === label || el.textContent?.startsWith(label),
      ),
    );
    expect(sections.every(Boolean)).toBe(true);

    for (let i = 0; i < sections.length - 1; i++) {
      expect(
        sections[i]!.compareDocumentPosition(sections[i + 1]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("gives admins a create-tournament CTA when the club has none", async () => {
    listClubsForUser.mockResolvedValue([
      {
        id: "club-1",
        name: "Smashville",
        skillLevel: 3,
        role: "ADMIN",
        status: "ACTIVE",
      },
    ]);
    render(await Home());

    expect(screen.getByText("No tournaments yet")).toBeInTheDocument();
    const cta = screen.getByRole("button", { name: "Create tournament" });
    expect(cta).toHaveAttribute("href", "/clubs/club-1/tournaments/new");
  });

  it("shows the top ten doubles records and links to tournaments", async () => {
    const leaderboard = Array.from({ length: 11 }, (_, index) => ({
      membershipId: `membership-${index}`,
      name: `Player ${index + 1}`,
      wins: 11 - index,
      losses: index,
      winPct: 75,
    }));
    const tournament = {
      id: "tournament-1",
      format: "DOUBLES",
      teamSize: null,
      status: "ACTIVE",
    };
    listTournamentsForClub.mockResolvedValue([tournament]);
    getClubLeaderboard.mockImplementation((_clubId: string, format: string) =>
      Promise.resolve(format === "DOUBLES" ? leaderboard : []),
    );

    render(await Home());

    expect(screen.getByText("Player 10")).toBeInTheDocument();
    expect(screen.queryByText("Player 11")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /tournaments/i })).toHaveAttribute(
      "href",
      "/clubs/club-1/tournaments",
    );
  });
});
