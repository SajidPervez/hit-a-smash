import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import BracketPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  getClubDetail: vi.fn(),
  getTournamentById: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
  redirect: vi.fn((destination: string) => {
    throw new Error(`REDIRECT:${destination}`);
  }),
}));

vi.mock("@/server/auth/serverSession", () => ({
  getCurrentUserFromCookies: mocks.getCurrentUserFromCookies,
}));
vi.mock("@/server/clubs/clubService", () => ({
  getClubDetail: mocks.getClubDetail,
}));
vi.mock("@/server/tournaments/tournamentService", () => ({
  getTournamentById: mocks.getTournamentById,
}));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
  useRouter: () => ({ refresh: vi.fn() }),
}));

const tournament = {
  id: "tournament-1",
  clubId: "club-1",
  format: "DOUBLES",
  structure: "SINGLE_ELIMINATION",
  status: "ACTIVE",
  entrants: [
    { id: "entrant-1", members: [{ userId: "user-1", name: "Ana" }] },
    { id: "entrant-2", members: [{ userId: "user-2", name: "Ben" }] },
  ],
  matches: [
    {
      id: "match-1",
      round: 1,
      stage: null,
      entrantAId: "entrant-1",
      entrantBId: "entrant-2",
      winnerId: "entrant-1",
      scoreA: 21,
      scoreB: 15,
      games: [],
    },
  ],
};

beforeEach(() => {
  mocks.getCurrentUserFromCookies.mockResolvedValue({
    id: "user-1",
  });
  mocks.getClubDetail.mockResolvedValue({
    id: "club-1",
    name: "Smashville",
    memberships: [{ userId: "user-1", id: "membership-1", status: "ACTIVE" }],
  });
  mocks.getTournamentById.mockResolvedValue(tournament);
});

describe("BracketPage", () => {
  it("renders the dedicated bracket for an active club member", async () => {
    render(
      await BracketPage({
        params: Promise.resolve({ clubId: "club-1", tournamentId: "tournament-1" }),
      }),
    );

    expect(screen.getByRole("heading", { name: "Doubles Knockout" })).toBeInTheDocument();
    expect(screen.getByText("Ana advances")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /matches/i })).toHaveAttribute(
      "href",
      "/matches?clubId=club-1&tournamentId=tournament-1",
    );
  });

  it("does not expose a removed member's bracket", async () => {
    mocks.getClubDetail.mockResolvedValue({
      id: "club-1",
      name: "Smashville",
      memberships: [{ userId: "user-1", id: "membership-1", status: "REMOVED" }],
    });

    await expect(
      BracketPage({
        params: Promise.resolve({ clubId: "club-1", tournamentId: "tournament-1" }),
      }),
    ).rejects.toThrow("NOT_FOUND");
  });
});
