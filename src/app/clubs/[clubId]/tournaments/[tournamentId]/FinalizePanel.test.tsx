import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import FinalizePanel from "./FinalizePanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("FinalizePanel", () => {
  it("shows an actionable cutoff error returned by finalization", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            groups: [
              {
                avgSkill: 3,
                members: [{ membershipId: "member-1", name: "Player 1" }],
              },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error:
              "Knockout cutoff (4) exceeds the 3 entrant(s) finalizing would produce. Enroll more members or create a tournament with a smaller cutoff.",
          }),
          { status: 400 },
        ),
      );

    render(
      <FinalizePanel
        tournamentId="tournament-1"
        enrolledRosterKey="member-1"
      />,
    );

    await userEvent.setup().click(
      await screen.findByRole("button", { name: "Generate schedule & bracket" }),
    );

    expect(
      await screen.findByText(/create a tournament with a smaller cutoff/i),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reloads the preview when the enrolled roster changes", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "Tournament has 0 enrolled members" }),
          { status: 400 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            groups: [
              {
                avgSkill: 3,
                members: [{ membershipId: "member-1", name: "Player 1" }],
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const { rerender } = render(
      <FinalizePanel
        tournamentId="tournament-1"
        enrolledRosterKey="member-1"
      />,
    );

    expect(await screen.findByText("Tournament has 0 enrolled members")).toBeInTheDocument();

    rerender(
      <FinalizePanel
        tournamentId="tournament-1"
        enrolledRosterKey="member-1,member-2"
      />,
    );

    expect(
      await screen.findByRole("button", { name: "Generate schedule & bracket" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  });
});
