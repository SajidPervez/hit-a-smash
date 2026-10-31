import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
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
});
