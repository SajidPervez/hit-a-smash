import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import TournamentPlanSummary from "./TournamentPlanSummary";
import type { TournamentPlan } from "@/server/tournaments/tournamentPlan";

const planned = (overrides: Partial<Extract<TournamentPlan, { status: "planned" }>> = {}) =>
  ({
    status: "planned",
    timeZone: "UTC",
    matchMinutes: 20,
    nowMs: Date.parse("2026-11-07T12:00:00Z"),
    remainingMatches: 12,
    placedInConfigured: 12,
    sessionsNeeded: 2,
    daysNeeded: 2,
    extraSessions: 0,
    repeatWeekdays: null,
    endsAtMs: Date.parse("2026-11-08T20:40:00Z"),
    byMatchId: {},
    restWarningMatchIds: [],
    sessions: [],
    ...overrides,
  }) as TournamentPlan;

describe("TournamentPlanSummary", () => {
  it("says nothing when no hours are set", () => {
    const { container } = render(
      <TournamentPlanSummary plan={{ status: "unplanned" }} isAdmin />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("gives the session count, days and estimated finish", () => {
    render(<TournamentPlanSummary plan={planned()} isAdmin={false} />);
    expect(screen.getByText(/ESTIMATE/)).toBeInTheDocument();
    expect(screen.getByText("2 sessions")).toBeInTheDocument();
    expect(screen.getByText("2 days")).toBeInTheDocument();
    expect(screen.getByText(/Sun, Nov 8, ~8:40 PM/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("uses singular wording for one session on one day", () => {
    render(
      <TournamentPlanSummary
        plan={planned({ sessionsNeeded: 1, daysNeeded: 1 })}
        isAdmin={false}
      />,
    );
    expect(screen.getByText("1 session")).toBeInTheDocument();
    expect(screen.getByText("1 day")).toBeInTheDocument();
  });

  it("warns when the configured sessions are not enough", () => {
    render(
      <TournamentPlanSummary
        plan={planned({ placedInConfigured: 9, extraSessions: 2 })}
        isAdmin={false}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "fit 9 of the 12 matches still to play. About 2 more sessions like the last one are needed, estimated on every day.",
    );
  });

  it("says which weekdays the extra sessions were estimated on", () => {
    render(
      <TournamentPlanSummary
        plan={planned({ placedInConfigured: 9, extraSessions: 1, repeatWeekdays: [3] })}
        isAdmin={false}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "About 1 more session like the last one is needed, estimated on Wednesdays.",
    );
  });

  it("tells only admins about back-to-back matches", () => {
    const plan = planned({ restWarningMatchIds: ["a", "b"] });
    const { rerender } = render(<TournamentPlanSummary plan={plan} isAdmin />);
    expect(screen.getByText(/2 matches are planned straight after/)).toBeInTheDocument();
    rerender(<TournamentPlanSummary plan={plan} isAdmin={false} />);
    expect(screen.queryByText(/planned straight after/)).not.toBeInTheDocument();
  });

  it("says when nothing is left to schedule", () => {
    render(
      <TournamentPlanSummary
        plan={planned({ endsAtMs: null, remainingMatches: 0 })}
        isAdmin={false}
      />,
    );
    expect(screen.getByText("No matches left to schedule.")).toBeInTheDocument();
  });

  it("asks an admin, but not a member, to add courts", () => {
    const plan: TournamentPlan = { status: "no-courts", timeZone: "UTC", matchMinutes: 20 };
    const { rerender, container } = render(<TournamentPlanSummary plan={plan} isAdmin />);
    expect(screen.getByText(/Add the club's courts/)).toBeInTheDocument();
    rerender(<TournamentPlanSummary plan={plan} isAdmin={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  describe("per-session table", () => {
    const at = (iso: string) => Date.parse(iso);
    const session = (day: number, slotsLeft: number, planned: number, projected = false) => ({
      startMs: at(`2026-11-0${day}T18:00:00Z`),
      endMs: at(`2026-11-0${day}T20:00:00Z`),
      projected,
      slotsLeft,
      planned,
    });

    it("lists each session with its room and the matches planned in it", () => {
      render(
        <TournamentPlanSummary
          plan={planned({ sessions: [session(2, 12, 12), session(3, 12, 5)] })}
          isAdmin={false}
        />,
      );
      const table = screen.getByRole("table", { name: "Sessions in the time plan" });
      const rows = within(table).getAllByRole("row");
      expect(rows).toHaveLength(3); // header + two sessions
      expect(rows[1]).toHaveTextContent("Mon, Nov 2, 6:00 PM to 8:00 PM");
      expect(rows[1]).toHaveTextContent("1212");
      expect(rows[2]).toHaveTextContent("Tue, Nov 3, 6:00 PM to 8:00 PM");
      expect(rows[2]).toHaveTextContent("125");
      expect(within(table).getByRole("columnheader", { name: "Slots left" })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "Matches planned" })).toBeInTheDocument();
    });

    it("tags a projected session", () => {
      render(
        <TournamentPlanSummary
          plan={planned({ sessions: [session(2, 12, 12), session(4, 12, 3, true)] })}
          isAdmin={false}
        />,
      );
      expect(screen.getAllByText("projected")).toHaveLength(1);
    });

    it("folds sessions beyond eight into 'and N more'", () => {
      const many = Array.from({ length: 11 }, (_, i) => ({
        ...session(2, 12, 1),
        startMs: at("2026-11-02T18:00:00Z") + i * 86_400_000,
        endMs: at("2026-11-02T20:00:00Z") + i * 86_400_000,
      }));
      render(<TournamentPlanSummary plan={planned({ sessions: many })} isAdmin={false} />);
      expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(9); // header + 8
      expect(screen.getByText("and 3 more sessions")).toBeInTheDocument();
    });

    it("shows no table when there are no sessions to list", () => {
      render(<TournamentPlanSummary plan={planned()} isAdmin={false} />);
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
    });
  });
});
