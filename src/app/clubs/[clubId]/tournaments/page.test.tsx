import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ClubTournamentsPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  getClubDetail: vi.fn(),
  ensureActiveClub: vi.fn(),
  listTournamentsForClub: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
}));
vi.mock("@/server/auth/serverSession", () => ({
  getCurrentUserFromCookies: mocks.getCurrentUserFromCookies,
}));
vi.mock("@/server/clubs/clubService", () => ({
  getClubDetail: mocks.getClubDetail,
}));
vi.mock("@/server/membership/membershipService", () => ({
  ensureActiveClub: mocks.ensureActiveClub,
}));
vi.mock("@/server/tournaments/tournamentService", () => ({
  listTournamentsForClub: mocks.listTournamentsForClub,
}));

describe("ClubTournamentsPage", () => {
  beforeEach(() => {
    mocks.getCurrentUserFromCookies.mockResolvedValue({
      id: "user-1",
      activeClubId: "club-1",
    });
    mocks.getClubDetail.mockResolvedValue({
      id: "club-1",
      name: "Smashville",
      memberships: [
        { userId: "user-1", status: "ACTIVE", role: "ADMIN" },
      ],
    });
    mocks.ensureActiveClub.mockResolvedValue(undefined);
    mocks.listTournamentsForClub.mockResolvedValue([
      {
        id: "tournament-1",
        title: "August 2026 Tournament",
        format: "DOUBLES",
        teamSize: null,
        status: "ENROLLING",
        _count: { entrants: 0 },
      },
    ]);
  });

  it("links enrolling tournaments to self-enrollment and admin management", async () => {
    render(
      await ClubTournamentsPage({
        params: Promise.resolve({ clubId: "club-1" }),
      }),
    );

    expect(
      screen.getByRole("button", { name: "Enroll / manage" }),
    ).toHaveAttribute(
      "href",
      "/clubs/club-1/tournaments/tournament-1",
    );
  });

  it("shows the invite code and how many more members are needed for a small club", async () => {
    mocks.getClubDetail.mockResolvedValue({
      id: "club-1",
      name: "Smashville",
      inviteCode: "2R26CA",
      memberships: [
        { userId: "user-1", status: "ACTIVE", role: "ADMIN" },
      ],
    });
    mocks.listTournamentsForClub.mockResolvedValue([]);

    render(
      await ClubTournamentsPage({
        params: Promise.resolve({ clubId: "club-1" }),
      }),
    );

    expect(await screen.findByText("2R26CA")).toBeInTheDocument();
    expect(
      screen.getByText(/invite 3 more players to unlock tournament creation/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Copy Code" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /create tournament/i }),
    ).not.toBeInTheDocument();
    // The empty state points the admin at the invite code too.
    expect(
      screen.getByText(/share the invite code above/i),
    ).toBeInTheDocument();
  });

  it("unlocks the create button and drops the invite nudge once the club has enough active members", async () => {
    mocks.getClubDetail.mockResolvedValue({
      id: "club-1",
      name: "Smashville",
      inviteCode: "2R26CA",
      memberships: [
        { userId: "user-1", status: "ACTIVE", role: "ADMIN" },
        { userId: "user-2", status: "ACTIVE", role: "MEMBER" },
        { userId: "user-3", status: "ACTIVE", role: "MEMBER" },
        { userId: "user-4", status: "ACTIVE", role: "MEMBER" },
      ],
    });
    mocks.listTournamentsForClub.mockResolvedValue([]);

    render(
      await ClubTournamentsPage({
        params: Promise.resolve({ clubId: "club-1" }),
      }),
    );

    expect(
      await screen.findByRole("button", { name: /create tournament/i }),
    ).toHaveAttribute("href", "/clubs/club-1/tournaments/new");
    expect(screen.queryByText("2R26CA")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/invite \d+ more players/i),
    ).not.toBeInTheDocument();
  });
});
