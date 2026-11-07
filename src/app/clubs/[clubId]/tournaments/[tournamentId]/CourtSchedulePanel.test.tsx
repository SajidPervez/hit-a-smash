import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import CourtSchedulePanel from "./CourtSchedulePanel";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
import type { CourtQueue, CourtQueueEntry } from "@/server/clubs/courtSchedule";
import type { PlannedMatch } from "@/server/tournaments/tournamentPlan";

const entry = (
  matchId: string,
  position: number,
  overrides: Partial<CourtQueueEntry> = {},
): CourtQueueEntry => ({
  matchId,
  tournamentId: "t1",
  tournamentTitle: "Open",
  round: 1,
  stage: null,
  position,
  sideA: [{ membershipId: `${matchId}a`, name: "Ann" }],
  sideB: [{ membershipId: `${matchId}b`, name: "Bob" }],
  ...overrides,
});

const queues: CourtQueue[] = [
  { courtId: "c1", label: "Court 1", entries: [entry("m1", 0), entry("m2", 1)] },
];

const planned: Record<string, PlannedMatch> = {
  m1: {
    startMs: Date.parse("2026-11-07T18:00:00Z"),
    endMs: Date.parse("2026-11-07T18:20:00Z"),
    courtId: "c1",
    courtLabel: "Court 1",
    suggestedCourt: false,
    restWarning: false,
  },
  m2: {
    startMs: Date.parse("2026-11-07T18:20:00Z"),
    endMs: Date.parse("2026-11-07T18:40:00Z"),
    courtId: "c1",
    courtLabel: "Court 1",
    suggestedCourt: false,
    restWarning: false,
  },
};

const panel = (props: Partial<Parameters<typeof CourtSchedulePanel>[0]> = {}) => (
  <CourtSchedulePanel
    queues={queues}
    warnings={[]}
    showWarnings={false}
    currentTournamentId="t1"
    currentMembershipId={null}
    {...props}
  />
);

describe("CourtSchedulePanel planned times", () => {
  it("shows no times when nothing is planned", () => {
    render(panel());
    expect(screen.queryByText(/~\d/)).not.toBeInTheDocument();
  });

  it("shows each queued match's estimated start beside its round", () => {
    render(panel({ planned, timeZone: "UTC" }));
    expect(screen.getByText("Round 1 · ~6:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Round 1 · ~6:20 PM")).toBeInTheDocument();
  });

  it("puts the day on a time that isn't today, so tomorrow never reads as tonight", () => {
    // "Now" is Friday; both matches are on Saturday the 7th.
    render(
      panel({ planned, timeZone: "UTC", nowMs: Date.parse("2026-11-06T20:00:00Z") }),
    );
    expect(screen.getByText("Round 1 · Sat, Nov 7 ~6:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Round 1 · Sat, Nov 7 ~6:20 PM")).toBeInTheDocument();
  });

  it("leaves the weekday off for a time today", () => {
    render(
      panel({ planned, timeZone: "UTC", nowMs: Date.parse("2026-11-07T12:00:00Z") }),
    );
    expect(screen.getByText("Round 1 · ~6:00 PM")).toBeInTheDocument();
  });

  it("leaves out the time for a match that isn't in the plan", () => {
    render(panel({ planned: { m1: planned.m1 }, timeZone: "UTC" }));
    expect(screen.getByText("Round 1 · ~6:00 PM")).toBeInTheDocument();
    expect(screen.getByText("Round 1")).toBeInTheDocument();
  });

  it("shows the time in your own matches too", () => {
    render(panel({ planned, timeZone: "UTC", currentMembershipId: "m2a" }));
    const mine = screen.getByRole("region", { name: "Your matches" });
    expect(within(mine).getByText("Round 1 · ~6:20 PM")).toBeInTheDocument();
  });
});

describe("CourtSchedulePanel summary slot", () => {
  it("shows the summary at the top of the schedule card", () => {
    render(panel({ summary: <p>About 3 sessions</p> }));
    const card = screen.getByText("COURT SCHEDULE").closest("[data-slot=card]")!;
    expect(within(card as HTMLElement).getByText("About 3 sessions")).toBeInTheDocument();
    expect(within(card as HTMLElement).getByText("Court 1".toUpperCase())).toBeInTheDocument();
  });

  it("still shows the plan when nothing is queued on a court yet", () => {
    render(panel({ queues: [], summary: <p>About 3 sessions</p> }));
    expect(screen.getByText("TIME PLAN")).toBeInTheDocument();
    expect(screen.getByText("About 3 sessions")).toBeInTheDocument();
    expect(screen.queryByText("COURT SCHEDULE")).not.toBeInTheDocument();
  });

  it("renders nothing when there is neither a queue nor a summary", () => {
    const { container } = render(panel({ queues: [] }));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CourtSchedulePanel held matches", () => {
  const holds = { m1: "Score Ann's Court 2 match first" };

  it("shows a held match as HELD with the reason, not as NOW", () => {
    render(panel({ holds }));
    const court = screen.getByText("COURT 1").parentElement!;
    const [first] = within(court).getAllByRole("listitem");
    expect(within(first).getByText("held")).toBeInTheDocument();
    expect(within(first).queryByText("now")).not.toBeInTheDocument();
    expect(
      within(first).getByText("Score Ann's Court 2 match first"),
    ).toBeInTheDocument();
  });

  it("leaves other matches as they were", () => {
    render(panel({ holds }));
    expect(screen.getAllByText("held")).toHaveLength(1);
    expect(screen.getByText("next")).toBeInTheDocument();
  });

  it("says held in your own matches too", () => {
    render(panel({ holds, currentMembershipId: "m1a" }));
    const mine = screen.getByRole("region", { name: "Your matches" });
    expect(within(mine).getByText("held")).toBeInTheDocument();
  });
});

describe("CourtSchedulePanel overdue matches", () => {
  const overdueQueues: CourtQueue[] = [
    {
      courtId: "c1",
      label: "Court 1",
      entries: [
        entry("m1", -1, { overdue: true }),
        entry("m2", 0),
        entry("m3", 1),
      ],
    },
  ];

  it("marks a match whose time is up as overdue and the next one as now", () => {
    render(panel({ queues: overdueQueues }));
    const court = screen.getByText("COURT 1").parentElement!;
    const [overdue, now] = within(court).getAllByRole("listitem");
    expect(within(overdue).getByText("overdue")).toBeInTheDocument();
    expect(within(now).getByText("now")).toBeInTheDocument();
  });

  it("tells a player in the match, and an admin, to enter the score", () => {
    const { unmount } = render(panel({ queues: overdueQueues, currentMembershipId: "m1a" }));
    expect(screen.getAllByText("· enter the score", { exact: false }).length).toBeGreaterThan(0);
    unmount();

    render(panel({ queues: overdueQueues, showWarnings: true }));
    expect(screen.getByText("· enter the score", { exact: false })).toBeInTheDocument();
  });

  it("only marks it overdue for everyone else, with no instruction", () => {
    render(panel({ queues: overdueQueues, currentMembershipId: "someone-else" }));
    expect(screen.getByText("overdue")).toBeInTheDocument();
    expect(screen.queryByText("· enter the score", { exact: false })).not.toBeInTheDocument();
  });

  it("lists an overdue match first in your own matches", () => {
    render(panel({ queues: overdueQueues, currentMembershipId: "m1a" }));
    const mine = screen.getByRole("region", { name: "Your matches" });
    expect(within(mine).getByText("overdue")).toBeInTheDocument();
    expect(within(mine).getByText("· enter the score", { exact: false })).toBeInTheDocument();
  });

  it("keeps an overdue card short: the hold reason belongs on the match, not here", () => {
    render(
      panel({
        queues: overdueQueues,
        currentMembershipId: "m1a",
        holds: { m1: "Score Gray's Court 2 match first" },
      }),
    );
    expect(screen.queryByText(/Score Gray's Court 2 match first/)).not.toBeInTheDocument();
    expect(screen.getAllByText("overdue").length).toBeGreaterThan(0);
  });

  it("only shouts HELD for a match that is on now or next; further back it looks normal", () => {
    const longQueue: CourtQueue[] = [
      {
        courtId: "c1",
        label: "Court 1",
        entries: [entry("m1", 0), entry("m2", 1), entry("m3", 2), entry("m4", 3)],
      },
    ];
    render(
      panel({
        queues: longQueue,
        holds: {
          m2: "Score Ann's Court 2 match first",
          m3: "Score Ann's Court 2 match first",
          m4: "Score Ann's Court 2 match first",
        },
      }),
    );
    // m2 is next: held. m3 and m4 are further back: ordinary queue entries.
    expect(screen.getAllByText("held")).toHaveLength(1);
    expect(screen.getAllByText("Score Ann's Court 2 match first")).toHaveLength(1);
    expect(screen.getByText("#3 in line")).toBeInTheDocument();
    expect(screen.getByText("#4 in line")).toBeInTheDocument();
  });

  it("counts positions without overdue matches, so a held match behind one is next", () => {
    const withOverdue: CourtQueue[] = [
      {
        courtId: "c1",
        label: "Court 1",
        entries: [
          entry("m1", -1, { overdue: true }),
          entry("m2", 0),
          entry("m3", 1),
        ],
      },
    ];
    render(panel({ queues: withOverdue, holds: { m3: "Score Ann's Court 2 match first" } }));
    expect(screen.getAllByText("held")).toHaveLength(1);
  });
});

describe("CourtSchedulePanel reordering", () => {
  const longQueue: CourtQueue[] = [
    {
      courtId: "c1",
      label: "Court 1",
      entries: ["m1", "m2", "m3", "m4", "m5", "m6"].map((id, at) => entry(id, at)),
    },
  ];

  it("gives an admin move buttons on each queued match", () => {
    render(panel({ canReorder: true }));

    expect(screen.getAllByRole("button", { name: "Move earlier" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Move later" })).toHaveLength(2);
  });

  it("gives nobody else any", () => {
    render(panel({ canReorder: false }));

    expect(screen.queryByRole("button", { name: "Move earlier" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Move later" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play next" })).not.toBeInTheDocument();
  });

  it("stops the first match moving earlier and the last moving later", () => {
    render(panel({ canReorder: true }));

    const earlier = screen.getAllByRole("button", { name: "Move earlier" });
    const later = screen.getAllByRole("button", { name: "Move later" });
    expect(earlier[0]).toBeDisabled();
    expect(earlier[1]).toBeEnabled();
    expect(later[0]).toBeEnabled();
    expect(later[1]).toBeDisabled();
  });

  it("offers Play next only on matches further back than next", () => {
    render(panel({ queues: longQueue, canReorder: true }));

    // Positions 0 and 1 are on now and next; 2 to 5 can jump to next.
    expect(screen.getAllByRole("button", { name: "Play next" })).toHaveLength(4);
  });

  it("shows an admin every queued match, not just the first few", () => {
    render(panel({ queues: longQueue, canReorder: true }));

    expect(screen.getAllByRole("button", { name: "Move earlier" })).toHaveLength(6);
    expect(screen.queryByText(/more waiting/)).not.toBeInTheDocument();
  });

  it("still folds a long queue for everyone else", () => {
    render(panel({ queues: longQueue }));

    expect(screen.getByText("+2 more waiting")).toBeInTheDocument();
  });

  it("leaves an overdue match alone: its score is owed, there is nothing to reorder", () => {
    const withOverdue: CourtQueue[] = [
      {
        courtId: "c1",
        label: "Court 1",
        entries: [entry("m1", -1, { overdue: true }), entry("m2", 0)],
      },
    ];
    render(panel({ queues: withOverdue, canReorder: true }));

    expect(screen.getAllByRole("button", { name: "Move earlier" })).toHaveLength(1);
  });
});
