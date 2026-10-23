import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import MatchesPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  getEffectiveActiveClub: vi.fn(),
  listTournamentsForClub: vi.fn(),
  getTournamentById: vi.fn(),
  getCourtSchedule: vi.fn(),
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
vi.mock("@/server/clubs/courtSchedule", async () => {
  const actual = await vi.importActual<typeof import("@/server/clubs/courtSchedule")>(
    "@/server/clubs/courtSchedule",
  );
  return { ...actual, getCourtSchedule: mocks.getCourtSchedule };
});

const summary = {
  id: "tournament-1",
  format: "DOUBLES",
  teamSize: null,
  status: "ACTIVE",
};

const tournament = {
  ...summary,
  reserveMembershipId: null as string | null,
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
      lineups: [],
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
      lineups: [],
    },
  ],
};

beforeEach(() => {
  mocks.getCurrentUserFromCookies.mockResolvedValue({
    id: "user-1",
    activeClubId: "club-1",
  });
  mocks.listClubsForUser.mockResolvedValue([
    { id: "club-1", name: "Smashville", membershipId: "membership-1" },
  ]);
  mocks.getEffectiveActiveClub.mockResolvedValue({
    id: "club-1",
    name: "Smashville",
    membershipId: "membership-1",
  });
  mocks.listTournamentsForClub.mockResolvedValue([summary]);
  mocks.getTournamentById.mockResolvedValue(tournament);
  mocks.getCourtSchedule.mockResolvedValue({ queues: [], warnings: [] });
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

  it("shows which court a match is on and where it is in that court's queue", async () => {
    mocks.getTournamentById.mockResolvedValue({
      ...tournament,
      matches: tournament.matches.map((match) => ({ ...match, courtId: "court-1" })),
    });
    mocks.getCourtSchedule.mockResolvedValue({
      queues: [
        {
          courtId: "court-1",
          label: "Court 1",
          entries: [
            { matchId: "match-other", position: 0 },
            { matchId: "match-mine", position: 1 },
          ],
        },
      ],
      warnings: [],
    });

    render(await MatchesPage({
      searchParams: Promise.resolve({ clubId: "club-1", tournamentId: "tournament-1" }),
    }));

    // Ana's own match is second on Court 1.
    expect(screen.getByText(/Court 1 · next/i)).toBeInTheDocument();
  });

  describe("when the player has no match in the current round", () => {
    // Five teams: one rests each round. Ana's team (entrant-1) rests in round 1
    // and plays Eve in round 2.
    const restTournament = () => ({
      ...tournament,
      entrants: [
        ...tournament.entrants,
        { id: "entrant-5", members: [{ userId: "user-5", name: "Eve" }] },
      ],
      matches: [
        { ...tournament.matches[1], id: "r1-other", round: 1, entrantAId: "entrant-3", entrantBId: "entrant-4" },
        { ...tournament.matches[1], id: "r1-eve", round: 1, entrantAId: "entrant-2", entrantBId: "entrant-5" },
        { ...tournament.matches[0], id: "r2-mine", round: 2, entrantAId: "entrant-1", entrantBId: "entrant-5" },
      ],
    });

    const open = async (view?: string) =>
      render(await MatchesPage({
        searchParams: Promise.resolve({
          clubId: "club-1",
          tournamentId: "tournament-1",
          ...(view ? { view } : {}),
        }),
      }));

    it("explains the rest round and shows their next match", async () => {
      mocks.getTournamentById.mockResolvedValue(restTournament());

      await open();

      expect(screen.getByText(/Your team doesn't play in this round/i)).toBeInTheDocument();
      expect(screen.getByText(/It rests this round/i)).toBeInTheDocument();
      expect(screen.getByText(/your next match/i, { selector: "span" })).toBeInTheDocument();
      expect(screen.getByText("Ana")).toBeInTheDocument();
      expect(screen.getByText(/vs Eve/i)).toBeInTheDocument();
      // Not someone else's match.
      expect(screen.queryByText("Cara")).not.toBeInTheDocument();
    });

    it("doesn't add the note in All Matches", async () => {
      mocks.getTournamentById.mockResolvedValue(restTournament());

      await open("all");

      expect(screen.queryByText(/Your team doesn't play/i)).not.toBeInTheDocument();
      expect(screen.getByText("Cara")).toBeInTheDocument();
    });

    it("tells the reserve they are not on a team", async () => {
      mocks.getTournamentById.mockResolvedValue({
        ...tournament,
        reserveMembershipId: "membership-1",
        entrants: tournament.entrants.slice(1),
        matches: [tournament.matches[1]],
      });

      await open();

      expect(screen.getByText(/You're the reserve, so you're not on a team/i)).toBeInTheDocument();
    });

    it("tells someone not in the draw that they are not on a team", async () => {
      mocks.getTournamentById.mockResolvedValue({
        ...tournament,
        entrants: tournament.entrants.slice(1),
        matches: [tournament.matches[1]],
      });

      await open();

      expect(screen.getByText("You're not on a team in this tournament.")).toBeInTheDocument();
    });

    it("lists a match the player was substituted into", async () => {
      mocks.getTournamentById.mockResolvedValue({
        ...tournament,
        entrants: tournament.entrants.slice(1),
        matches: [
          {
            ...tournament.matches[0],
            entrantAId: "entrant-2",
            entrantBId: "entrant-3",
            lineups: [{ entrantId: "entrant-2", membershipId: "membership-1" }],
          },
        ],
      });

      await open();

      expect(screen.getByText(/vs Cara/i)).toBeInTheDocument();
      // Listed, but score entry stays with the entrant's own members and admins.
      expect(screen.queryByRole("button", { name: /record score/i })).not.toBeInTheDocument();
    });
  });
});
