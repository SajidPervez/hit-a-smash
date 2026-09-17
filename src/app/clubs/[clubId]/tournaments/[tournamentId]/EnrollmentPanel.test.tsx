import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EnrollmentPanel from "./EnrollmentPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

function enrolled(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    membershipId: `membership-${index}`,
    name: `Player ${index + 1}`,
    enrolledByAdmin: true,
  }));
}

describe("EnrollmentPanel", () => {
  it("scrolls to pairing review when the roster is ready", async () => {
    const scrollIntoView = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView,
    });

    render(
      <>
        <EnrollmentPanel
          tournamentId="tournament-1"
          enrolled={enrolled(4)}
          notEnrolled={[]}
          isAdmin
          currentMembershipId="membership-0"
        />
        <div id="finalize-tournament" />
      </>,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("link", { name: "Review pairings ↓" }));

    expect(scrollIntoView).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "start",
    });
  });

  it("points an admin to pairing review when the roster is ready", () => {
    render(
      <EnrollmentPanel
        tournamentId="tournament-1"
        enrolled={enrolled(4)}
        notEnrolled={[]}
        isAdmin
        currentMembershipId="membership-0"
      />,
    );

    expect(
      screen.getByText("Next step: review pairings, then lock the roster"),
    ).toBeInTheDocument();
    expect(screen.getByText(/All active club members are enrolled\./)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Review pairings ↓" }),
    ).toHaveAttribute("href", "#finalize-tournament");
  });

  it("explains the minimum roster before pairing review is available", () => {
    render(
      <EnrollmentPanel
        tournamentId="tournament-1"
        enrolled={enrolled(3)}
        notEnrolled={[
          { membershipId: "membership-3", name: "Player 4" },
        ]}
        isAdmin
        currentMembershipId="membership-0"
      />,
    );

    expect(screen.getByText("Next step: enroll at least 4 members")).toBeInTheDocument();
    expect(
      screen.getByText(/the pairing preview will appear once 4 members are enrolled/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Review pairings/i })).not.toBeInTheDocument();
  });
});
