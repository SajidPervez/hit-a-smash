import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import ClubTournamentsPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  getClubDetail: vi.fn(),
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

  it("gives live and finished tournaments both a Details link and a Matches link", async () => {
    mocks.listTournamentsForClub.mockResolvedValue([
      {
        id: "live-1",
        title: "October 2026 Tournament",
        format: "DOUBLES",
        teamSize: null,
        status: "ACTIVE",
        _count: { entrants: 9 },
      },
      {
        id: "done-1",
        title: "September 2026 Tournament",
        format: "SINGLES",
        teamSize: null,
        status: "COMPLETED",
        _count: { entrants: 8 },
      },
    ]);

    render(
      await ClubTournamentsPage({
        params: Promise.resolve({ clubId: "club-1" }),
      }),
    );

    const details = screen.getAllByRole("button", { name: "Details" });
    const matches = screen.getAllByRole("button", { name: "Matches" });
    expect(details.map((el) => el.getAttribute("href"))).toEqual([
      "/clubs/club-1/tournaments/live-1",
      "/clubs/club-1/tournaments/done-1",
    ]);
    expect(matches.map((el) => el.getAttribute("href"))).toEqual([
      "/matches?clubId=club-1&tournamentId=live-1",
      "/matches?clubId=club-1&tournamentId=done-1",
    ]);
    // Enrolling-only wording doesn't leak onto these.
    expect(screen.queryByRole("button", { name: "Enroll / manage" })).not.toBeInTheDocument();
  });

  it("makes each tournament's title a link to its full page", async () => {
    render(
      await ClubTournamentsPage({
        params: Promise.resolve({ clubId: "club-1" }),
      }),
    );

    expect(
      screen.getByRole("link", { name: "August 2026 Tournament" }),
    ).toHaveAttribute("href", "/clubs/club-1/tournaments/tournament-1");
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
