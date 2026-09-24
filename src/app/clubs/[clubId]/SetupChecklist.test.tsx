import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SetupChecklist from "./SetupChecklist";

function renderChecklist(
  overrides: Partial<{
    activeMemberCount: number;
    hasAnyTournament: boolean;
  }> = {},
) {
  return render(
    <SetupChecklist
      clubId="club-1"
      membershipId="mem-1"
      clubName="Smash Club"
      inviteCode="AB2CD3"
      activeMemberCount={overrides.activeMemberCount ?? 1}
      hasAnyTournament={overrides.hasAnyTournament ?? false}
    />,
  );
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
});

describe("SetupChecklist", () => {
  it("shows remaining steps with a working invite-code reveal and create link", async () => {
    const user = userEvent.setup();
    renderChecklist({ activeMemberCount: 1, hasAnyTournament: false });

    expect(screen.getByText(/1 of 3/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Recruit players — 1 of 4 active/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Show invite code" }),
    );
    expect(screen.getByText("AB2CD3")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /copy code/i }),
    ).toBeInTheDocument();

    const createLink = screen.getByRole("link", {
      name: /create a tournament/i,
    });
    expect(createLink).toHaveAttribute(
      "href",
      "/clubs/club-1/tournaments/new",
    );
  });

  it("shows the all-set state once the club has 4 active members and a tournament", () => {
    renderChecklist({ activeMemberCount: 4, hasAnyTournament: true });

    expect(screen.getByText(/all set/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Show invite code" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /create a tournament/i }),
    ).not.toBeInTheDocument();
  });

  it("dismisses the card and persists the dismissal", async () => {
    const user = userEvent.setup();
    renderChecklist();

    await user.click(
      screen.getByRole("button", { name: /dismiss setup checklist/i }),
    );

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/memberships/mem-1/checklist-dismiss",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(screen.queryByText(/set up smash club/i)).not.toBeInTheDocument();
  });
});
