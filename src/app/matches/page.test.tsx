import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MatchesPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  getEffectiveActiveClub: vi.fn(),
  listTournamentsForClub: vi.fn(),
  getTournamentById: vi.fn(),
}));

vi.mock("@/server/auth/serverSession", () => ({
  getCurrentUserFromCookies: mocks.getCurrentUserFromCookies,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

vi.mock("@/server/membership/membershipService", () => ({
  listClubsForUser: mocks.listClubsForUser,
  getEffectiveActiveClub: mocks.getEffectiveActiveClub,
}));
vi.mock("@/server/tournaments/tournamentService", () => ({
  listTournamentsForClub: mocks.listTournamentsForClub,
  getTournamentById: mocks.getTournamentById,
}));

const summary = {
  id: "tournament-1",
  format: "DOUBLES",
  teamSize: null,
  status: "ACTIVE",
};

const tournament = {
  ...summary,
  entrants: [
    { id: "entrant-1", members: [{ userId: "user-1", name: "Ana" }] },
    { id: "entrant-2", members: [{ userId: "user-2", name: "Ben" }] },
    { id: "entrant-3", members: [{ userId: "user-3", name: "Cara" }] },
    { id: "entrant-4", members: [{ userId: "user-4", name: "Dan" }] },
  ],
  matches: [
    {
      id: "match-mine",
      round: 1,
      stage: null,
      entrantAId: "entrant-1",
      entrantBId: "entrant-2",
      winnerId: null,
      scoreA: null,
      scoreB: null,
      games: [],
    },
    {
      id: "match-other",
      round: 1,
      stage: null,
      entrantAId: "entrant-3",
      entrantBId: "entrant-4",
      winnerId: null,
      scoreA: null,
      scoreB: null,
      games: [],
    },
  ],
};

beforeEach(() => {
  mocks.getCurrentUserFromCookies.mockResolvedValue({
    id: "user-1",
    activeClubId: "club-1",
  });
  mocks.listClubsForUser.mockResolvedValue([
    { id: "club-1", name: "Smashville" },
  ]);
  mocks.getEffectiveActiveClub.mockResolvedValue({
    id: "club-1",
    name: "Smashville",
  });
  mocks.listTournamentsForClub.mockResolvedValue([summary]);
  mocks.getTournamentById.mockResolvedValue(tournament);
});

describe("MatchesPage", () => {
  it("defaults to My Matches and filters the current round to the player", async () => {
    render(await MatchesPage({
      searchParams: Promise.resolve({
        clubId: "club-1",
        tournamentId: "tournament-1",
      }),
    }));

    expect(screen.getByRole("heading", { name: "Doubles" })).toBeInTheDocument();
    expect(screen.getByText("Ana")).toBeInTheDocument();
    expect(screen.getByText(/vs Ben/i)).toBeInTheDocument();
    expect(screen.queryByText("Cara")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "My Matches" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("shows every match in All Matches while keeping score entry participant-only", async () => {
    render(await MatchesPage({
      searchParams: Promise.resolve({
        clubId: "club-1",
        tournamentId: "tournament-1",
        view: "all",
      }),
    }));

    expect(screen.getByText("Cara")).toBeInTheDocument();
    expect(screen.getByText(/vs Dan/i)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "All Matches" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(
      screen.getAllByRole("button", { name: /record score/i }),
    ).toHaveLength(1);
  });
});
