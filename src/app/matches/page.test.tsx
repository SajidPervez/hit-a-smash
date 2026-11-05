import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import MatchesPage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  getEffectiveActiveClub: vi.fn(),
  listTournamentsForClub: vi.fn(),
  getTournamentById: vi.fn(),
  getCourtSchedule: vi.fn(),
  getTournamentPlan: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`);
  }),
}));

vi.mock("@/server/auth/serverSession", () => ({
  getCurrentUserFromCookies: mocks.getCurrentUserFromCookies,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  redirect: mocks.redirect,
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
vi.mock("@/server/tournaments/tournamentPlan", async () => {
  const actual = await vi.importActual<typeof import("@/server/tournaments/tournamentPlan")>(
    "@/server/tournaments/tournamentPlan",
  );
  return { ...actual, getTournamentPlan: mocks.getTournamentPlan };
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

const open = async (search: Record<string, string> = {}) =>
  render(
    await MatchesPage({
      searchParams: Promise.resolve({
        clubId: "club-1",
        tournamentId: "tournament-1",
        ...search,
      }),
    }),
  );

/** The match cards inside the section with this heading, in page order. */
const sectionMatches = (title: RegExp) => {
  const heading = screen.getByText(title, { selector: "span" });
  const card = heading.closest("[data-slot=card]") as HTMLElement;
  return within(card).getAllByRole("article");
};

beforeEach(() => {
  mocks.redirect.mockClear();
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
  mocks.getTournamentPlan.mockResolvedValue({ status: "unplanned" });
});

describe("MatchesPage", () => {
  it("names the tournament in the heading, with its format beside the club", async () => {
    mocks.getTournamentById.mockResolvedValue({ ...tournament, title: "Wednesday Smashers" });

    await open();

    expect(screen.getByRole("heading", { name: "Wednesday Smashers" })).toBeInTheDocument();
    expect(screen.getByText(/MATCHES · Smashville · Doubles/)).toBeInTheDocument();
  });

  it("defaults to My Matches and filters to the player's matches", async () => {
    await open();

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
    await open({ view: "all" });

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

    await open();

    // Ana's own match is second on Court 1.
    expect(screen.getByText(/Court 1 · next/i)).toBeInTheDocument();
  });

  describe("all of a player's matches, in the order they are played", () => {
    // Ana plays Ben (round 1, done), Cara (round 2, on court now), Dan
    // (round 3, next on the court), Eve (round 4) and Fay (round 5, unplaced).
    const base = tournament.matches[0];
    const entrants = [
      ...tournament.entrants,
      { id: "entrant-5", members: [{ userId: "user-5", name: "Eve" }] },
      { id: "entrant-6", members: [{ userId: "user-6", name: "Fay" }] },
    ];
    const ana = (id: string, round: number, opponent: string, extra = {}) => ({
      ...base,
      id,
      round,
      stage: "GROUP",
      entrantAId: "entrant-1",
      entrantBId: opponent,
      courtId: null,
      ...extra,
    });
    const tonight = Date.parse("2026-11-04T19:00:00Z");
    const matches = [
      // Listed out of order on purpose: the page must sort them.
      ana("r5", 5, "entrant-6"),
      ana("r1", 1, "entrant-2", { winnerId: "entrant-1", courtId: null }),
      ana("r3", 3, "entrant-4", { courtId: "court-1" }),
      ana("r4", 4, "entrant-5"),
      ana("r2", 2, "entrant-3", { courtId: "court-1" }),
    ];

    beforeEach(() => {
      mocks.getTournamentById.mockResolvedValue({
        ...tournament,
        structure: "GROUP_KNOCKOUT",
        bestOf3: false,
        knockoutBestOf3: null,
        entrants,
        matches,
      });
      mocks.getCourtSchedule.mockResolvedValue({
        queues: [
          {
            courtId: "court-1",
            label: "Court 1",
            entries: [
              { matchId: "r2", position: 0 },
              { matchId: "r3", position: 1 },
            ],
          },
        ],
        warnings: [],
      });
      mocks.getTournamentPlan.mockResolvedValue({
        status: "planned",
        timeZone: "UTC",
        nowMs: tonight,
        byMatchId: {
          r2: { startMs: tonight },
          r3: { startMs: tonight + 20 * 60_000 },
          r4: { startMs: tonight + 40 * 60_000 },
          r5: { startMs: tonight + 60 * 60_000 },
        },
      });
    });

    it("sorts them into on court now, up next and later", async () => {
      await open();

      expect(within(sectionMatches(/On court now \(1\)/)[0]).getByText(/vs Cara/)).toBeInTheDocument();
      expect(within(sectionMatches(/Up next \(1\)/)[0]).getByText(/vs Dan/)).toBeInTheDocument();
      const later = sectionMatches(/Later \(2\)/);
      expect(within(later[0]).getByText(/vs Eve/)).toBeInTheDocument();
      expect(within(later[1]).getByText(/vs Fay/)).toBeInTheDocument();
    });

    it("shows the round, the estimated time and the court on each match", async () => {
      await open();

      const now = sectionMatches(/On court now/)[0];
      expect(within(now).getByText(/Group · Round 2 · ~7:00 PM/)).toBeInTheDocument();
      expect(within(now).getByText(/Court 1 · now/)).toBeInTheDocument();
      expect(
        within(sectionMatches(/Later/)[1]).getByText(/Group · Round 5 · ~8:00 PM/),
      ).toBeInTheDocument();
    });

    it("lets the player record a score from the list", async () => {
      await open();

      expect(
        within(sectionMatches(/On court now/)[0]).getByRole("button", { name: /record game 1 score/i }),
      ).toBeInTheDocument();
    });

    it("folds finished matches into a Played section, closed by default", async () => {
      await open();

      const played = screen.getByText(/Played \(1\)/);
      const details = played.closest("details") as HTMLDetailsElement;
      expect(details.open).toBe(false);
      expect(within(details).getByText(/vs Ben/)).toBeInTheDocument();
      // It is not repeated among the matches still to play.
      expect(screen.getAllByText(/vs Ben/)).toHaveLength(1);
    });

    it("lists the whole tournament in All Matches, in the same order", async () => {
      await open({ view: "all" });

      expect(sectionMatches(/On court now/)).toHaveLength(1);
      expect(sectionMatches(/Up next/)).toHaveLength(1);
      expect(sectionMatches(/Later/)).toHaveLength(2);
    });
  });

  describe("when the player is not playing", () => {
    it("shows a rest-round player their later match without any round note", async () => {
      // Five teams: Ana's team rests in round 1 and plays Eve in round 2.
      mocks.getTournamentById.mockResolvedValue({
        ...tournament,
        entrants: [
          ...tournament.entrants,
          { id: "entrant-5", members: [{ userId: "user-5", name: "Eve" }] },
        ],
        matches: [
          { ...tournament.matches[1], id: "r1-other", round: 1 },
          { ...tournament.matches[1], id: "r1-eve", round: 1, entrantAId: "entrant-2", entrantBId: "entrant-5" },
          { ...tournament.matches[0], id: "r2-mine", round: 2, entrantAId: "entrant-1", entrantBId: "entrant-5" },
        ],
      });

      await open();

      expect(screen.getByText("Ana")).toBeInTheDocument();
      expect(screen.getByText(/vs Eve/i)).toBeInTheDocument();
      expect(screen.queryByText("Cara")).not.toBeInTheDocument();
      expect(screen.queryByText(/doesn't play in/i)).not.toBeInTheDocument();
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

    it("says there is nothing to play yet before the draw", async () => {
      mocks.getTournamentById.mockResolvedValue({
        ...tournament,
        status: "ENROLLING",
        matches: [],
      });

      await open();

      expect(screen.getByText("Matches appear after the tournament is finalized")).toBeInTheDocument();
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

  describe("opening Matches without choosing a tournament", () => {
    const openBare = (search: Record<string, string> = {}) =>
      MatchesPage({ searchParams: Promise.resolve({ clubId: "club-1", ...search }) });

    it("goes straight to the one live tournament", async () => {
      await expect(openBare()).rejects.toThrow("REDIRECT /matches?clubId=club-1&tournamentId=tournament-1");
    });

    it("keeps the chooser when more than one tournament is live", async () => {
      mocks.listTournamentsForClub.mockResolvedValue([
        summary,
        { ...summary, id: "tournament-2", format: "SINGLES" },
      ]);

      render(await openBare());

      expect(screen.getByRole("heading", { name: "Choose a tournament" })).toBeInTheDocument();
      expect(mocks.redirect).not.toHaveBeenCalled();
    });

    it("shows the chooser when asked to, even with one live tournament", async () => {
      render(await openBare({ choose: "1" }));

      expect(screen.getByRole("heading", { name: "Choose a tournament" })).toBeInTheDocument();
    });

    it("tells two doubles tournaments apart by name on the chooser cards", async () => {
      mocks.listTournamentsForClub.mockResolvedValue([
        { ...summary, id: "tournament-1", title: "Wednesday Smashers" },
        { ...summary, id: "tournament-2", title: "Sunday Open" },
      ]);

      render(await openBare());

      expect(screen.getByText("Wednesday Smashers")).toBeInTheDocument();
      expect(screen.getByText("Sunday Open")).toBeInTheDocument();
      expect(screen.getAllByText("Doubles")).toHaveLength(2);
    });

    it("lists the player's matches across tournaments, each linking to its own tournament", async () => {
      mocks.listTournamentsForClub.mockResolvedValue([
        { ...summary, id: "tournament-1", title: "Wednesday Smashers" },
        { ...summary, id: "tournament-2", title: "Sunday Open" },
      ]);
      const player = (name: string, membershipId: string) => ({ membershipId, name });
      mocks.getCourtSchedule.mockResolvedValue({
        queues: [
          {
            courtId: "court-1",
            label: "Court 1",
            entries: [
              {
                matchId: "m-sun",
                tournamentId: "tournament-2",
                tournamentTitle: "Sunday Open",
                round: 2,
                stage: "GROUP",
                position: 1,
                sideA: [player("Ana", "membership-1")],
                sideB: [player("Eve", "membership-9")],
              },
              {
                matchId: "m-wed",
                tournamentId: "tournament-1",
                tournamentTitle: "Wednesday Smashers",
                round: 4,
                stage: "GROUP",
                position: 0,
                sideA: [player("Ana", "membership-1")],
                sideB: [player("Ben", "membership-2")],
                teamB: "Net Ninjas",
              },
              {
                matchId: "m-not-mine",
                tournamentId: "tournament-1",
                tournamentTitle: "Wednesday Smashers",
                round: 4,
                stage: "GROUP",
                position: 2,
                sideA: [player("Cara", "membership-3")],
                sideB: [player("Dan", "membership-4")],
              },
            ],
          },
        ],
        warnings: [],
      });

      render(await openBare());

      expect(screen.getByText("YOUR NEXT MATCHES (2)")).toBeInTheDocument();
      const links = screen
        .getAllByRole("link")
        .filter((link) => link.getAttribute("href")?.startsWith("/matches?clubId=club-1&tournamentId="));
      const mine = links.filter((link) => /Court 1 ·/.test(link.textContent ?? ""));
      // On court now first, then next; not someone else's match.
      expect(mine.map((link) => link.getAttribute("href"))).toEqual([
        "/matches?clubId=club-1&tournamentId=tournament-1",
        "/matches?clubId=club-1&tournamentId=tournament-2",
      ]);
      expect(mine[0]).toHaveTextContent("Wednesday Smashers · Round 4");
      expect(mine[0]).toHaveTextContent("Ana vs Net Ninjas");
      expect(mine[0]).toHaveTextContent("Court 1 · now");
      expect(mine[1]).toHaveTextContent("Sunday Open · Round 2");
      expect(mine[1]).toHaveTextContent("Court 1 · next");
      expect(screen.queryByText(/Cara/)).not.toBeInTheDocument();
    });

    it("leaves the combined list out when none of the player's matches is on a court", async () => {
      render(await openBare({ choose: "1" }));

      expect(screen.queryByText(/YOUR NEXT MATCHES/)).not.toBeInTheDocument();
    });

    it("offers a way back to the chooser from a tournament when there are several", async () => {
      mocks.listTournamentsForClub.mockResolvedValue([
        summary,
        { ...summary, id: "tournament-2", format: "SINGLES" },
      ]);

      await open();

      expect(screen.getByRole("link", { name: "Switch tournament" })).toHaveAttribute(
        "href",
        "/matches?clubId=club-1&choose=1",
      );
    });
  });
});
