import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Home from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  listTournamentsForClub: vi.fn(),
  getClubLeaderboard: vi.fn(),
}));
const {
  getCurrentUserFromCookies,
  listClubsForUser,
  listTournamentsForClub,
  getClubLeaderboard,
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
  });

  it("shows explicit empty states for a club without activity", async () => {
    render(await Home());

    expect(screen.getByText("No doubles records yet")).toBeInTheDocument();
    expect(screen.getByText("No tournaments yet")).toBeInTheDocument();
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
