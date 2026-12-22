import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import Home, { generateMetadata } from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  listTournamentsForClub: vi.fn(),
  getClubLeaderboard: vi.fn(),
  getClubActivitySummary: vi.fn(),
  getHomeStandings: vi.fn(),
  getTournamentChampion: vi.fn(),
}));
const {
  getCurrentUserFromCookies,
  listClubsForUser,
  listTournamentsForClub,
  getClubLeaderboard,
  getClubActivitySummary,
  getHomeStandings,
  getTournamentChampion,
} = mocks;

vi.mock("@/server/tournaments/homeStandings", () => ({
  getHomeStandings: mocks.getHomeStandings,
}));
vi.mock("@/server/tournaments/champion", () => ({
  getTournamentChampion: mocks.getTournamentChampion,
}));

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
describe("Home metadata", () => {
  it("targets badminton tournament software for signed-out visitors", async () => {
    getCurrentUserFromCookies.mockResolvedValue(null);
    const meta = await generateMetadata();
    expect(meta.title).toBe(
      "Free Badminton Tournament Software for Clubs | HITASMASH",
    );
    expect(String(meta.title).length).toBeLessThanOrEqual(60);
    expect(String(meta.description).length).toBeLessThanOrEqual(160);
  });

  it("leaves the app-wide defaults for signed-in people", async () => {
    getCurrentUserFromCookies.mockResolvedValue({ id: "u1" });
    expect(await generateMetadata()).toEqual({});
  });
});

describe("Home for signed-out visitors", () => {
  it("shows the landing page with links to sign in and to the source", async () => {
    getCurrentUserFromCookies.mockResolvedValue(null);

    render(await Home());

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Free badminton tournament software for clubs",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login",
    );
    // The free bracket generator leads each set of calls to action, just
    // before "Open the live app".
    const generatorLinks = screen.getAllByRole("link", {
      name: "Free bracket generator",
    });
    expect(generatorLinks.length).toBeGreaterThan(0);
    for (const link of generatorLinks) {
      expect(link).toHaveAttribute("href", "/badminton-bracket-generator");
      expect(link.nextElementSibling).toHaveTextContent("Open the live app");
    }
    for (const link of screen.getAllByRole("link", {
      name: /Open the live app/,
    })) {
      expect(link).toHaveAttribute("href", "https://hitasmash.com/login");
    }
    for (const link of screen.getAllByRole("link", {
      name: /View source on GitHub/,
    })) {
      expect(link).toHaveAttribute(
        "href",
        "https://github.com/SajidPervez/hit-a-smash",
      );
    }
    expect(
      screen.getByRole("heading", { name: /Run your club from Claude or ChatGPT/ }),
    ).toBeInTheDocument();
    // No club data is loaded for an anonymous visitor.
    expect(listClubsForUser).not.toHaveBeenCalled();
  });

  it("links the formats feature to the round robin plus knockout page", async () => {
    getCurrentUserFromCookies.mockResolvedValue(null);

    render(await Home());

    expect(
      screen.getByRole("link", { name: /How round robin plus knockout works/ }),
    ).toHaveAttribute("href", "/round-robin-knockout");
  });

  it("answers whether it is free once, with a buy-me-a-coffee button", async () => {
    getCurrentUserFromCookies.mockResolvedValue(null);

    render(await Home());

    expect(
      screen.getAllByRole("heading", { level: 3, name: "Is this software free to use?" }),
    ).toHaveLength(1);
    expect(screen.queryByText(/How much does tournament software cost/)).toBeNull();
    const coffee = screen.getByRole("link", { name: "Buy me a coffee" });
    expect(coffee).toHaveAttribute("href", "https://buymeacoffee.com/sajidp");
    expect(coffee).toHaveAttribute("target", "_blank");
    expect(coffee).toHaveAttribute("rel", expect.stringContaining("noreferrer"));
  });
});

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
    getHomeStandings.mockResolvedValue(null);
    getTournamentChampion.mockResolvedValue(null);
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

  describe("champion on a completed tournament", () => {
    const completed = {
      id: "tournament-1",
      title: "The Smash Bash 2026",
      format: "DOUBLES",
      teamSize: null,
      status: "COMPLETED",
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 4,
    };

    it("names the champion team and its players on the card", async () => {
      listTournamentsForClub.mockResolvedValue([completed]);
      getTournamentChampion.mockResolvedValue({
        teamName: "Fast & Furious",
        playerNames: ["Asim Ahmad", "Rizwan Muhammad Ariff"],
      });

      render(await Home());

      expect(getTournamentChampion).toHaveBeenCalledWith(completed);
      expect(screen.getByText("CHAMPION")).toBeInTheDocument();
      expect(screen.getByText("Fast & Furious")).toBeInTheDocument();
      expect(screen.getByText("Asim Ahmad & Rizwan Muhammad Ariff")).toBeInTheDocument();
    });

    it("shows just the players when the champion has no team name", async () => {
      listTournamentsForClub.mockResolvedValue([completed]);
      getTournamentChampion.mockResolvedValue({
        teamName: null,
        playerNames: ["Ali", "Ahmad Imtiaz"],
      });

      render(await Home());

      expect(screen.getByText("Ali & Ahmad Imtiaz")).toBeInTheDocument();
    });

    it("shows no champion line when there isn't one", async () => {
      listTournamentsForClub.mockResolvedValue([completed]);

      render(await Home());

      expect(screen.queryByText("CHAMPION")).not.toBeInTheDocument();
    });
  });

  describe("standings card", () => {
    const standings = {
      tournamentId: "tournament-1",
      title: "The Smash Bash 2026",
      knockoutCutoff: 2,
      rows: [
        { entrantId: "e1", rank: 1, wins: 2, losses: 0, pointRatio: 1.4, pointsWon: 42, pointsLost: 30, name: "Ali & Ahmad", badge: undefined },
        { entrantId: "e2", rank: 2, wins: 1, losses: 1, pointRatio: 1, pointsWon: 36, pointsLost: 36, name: "Abdullah & Yusuf", badge: undefined },
        { entrantId: "e3", rank: 3, wins: 0, losses: 2, pointRatio: 0.7, pointsWon: 30, pointsLost: 42, name: "Adnan & Murtaza", badge: undefined },
      ],
    };
    const liveTournament = {
      id: "tournament-1",
      title: "The Smash Bash 2026",
      format: "DOUBLES",
      teamSize: null,
      status: "ACTIVE",
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 2,
    };

    it("shows the live tournament's standings under Match Center, with a link to the full page", async () => {
      listTournamentsForClub.mockResolvedValue([liveTournament]);
      getHomeStandings.mockResolvedValue(standings);

      const { container } = render(await Home());

      expect(getHomeStandings).toHaveBeenCalledWith(liveTournament);
      expect(screen.getByText(/STANDINGS · The Smash Bash 2026/)).toBeInTheDocument();
      expect(screen.getByText("Ali & Ahmad")).toBeInTheDocument();
      expect(screen.getByText("Adnan & Murtaza")).toBeInTheDocument();
      expect(screen.getByText("Top 2 go through to the knockout.")).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: /Full standings and matches/ }),
      ).toHaveAttribute("href", "/clubs/club-1/tournaments/tournament-1");

      const label = (text: string) =>
        Array.from(container.querySelectorAll("span")).find((el) =>
          el.textContent?.startsWith(text),
        )!;
      const follows = (a: Element, b: Element) =>
        Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(follows(label("MATCH CENTER"), label("STANDINGS"))).toBe(true);
      expect(follows(label("STANDINGS"), label("CLUB ACTIVITY"))).toBe(true);
    });

    it("leaves the card out when there are no standings to show", async () => {
      listTournamentsForClub.mockResolvedValue([liveTournament]);
      getHomeStandings.mockResolvedValue(null);

      render(await Home());

      expect(screen.queryByText(/STANDINGS/)).not.toBeInTheDocument();
    });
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
