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

  it("asks the admin how to handle an odd roster, saves the choice, then loads the pairing", async () => {
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Odd number of players (7). Choose how to handle the extra player.",
            code: "ODD_STRATEGY_REQUIRED",
            playerCount: 7,
          }),
          { status: 409 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ tournament: {} }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            groups: [
              { avgSkill: 3, members: [{ membershipId: "a", name: "A", skill: 3 }, { membershipId: "b", name: "B", skill: 3 }] },
            ],
            reserve: { membershipId: "r", name: "Rae" },
            seed: 1,
            refill: 0,
            shownKeys: [],
          }),
          { status: 200 },
        ),
      );

    render(<FinalizePanel tournamentId="tournament-1" enrolledRosterKey="a,b" />);

    expect(
      await screen.findByText("Odd number of players (7). Choose how to handle the extra player."),
    ).toBeInTheDocument();
    const trio = screen.getByRole("radio", { name: /Rotating trio/ });
    expect(trio).toBeEnabled();
    // Rotating trio is the default; choose Reserve to match the request below.
    expect(trio).toBeChecked();
    await userEvent.setup().click(screen.getByRole("radio", { name: /Reserve player/ }));

    await userEvent.setup().click(screen.getByRole("button", { name: "Apply choice" }));

    expect(await screen.findByText(/Rae/)).toBeInTheDocument();
    const [, putCall] = (fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(putCall[0]).toBe("/api/tournaments/tournament-1/odd-strategy");
    expect(JSON.parse(putCall[1].body)).toEqual({ strategy: "RESERVE" });
  });

  it("reshuffles, shows the balance label, and reports when no other pairing exists", async () => {
    const group = (a: string, b: string) => ({
      avgSkill: 3,
      members: [
        { membershipId: a, name: a, skill: 4 },
        { membershipId: b, name: b, skill: 2 },
      ],
    });
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            groups: [group("a", "b"), group("c", "d")],
            seed: 5,
            refill: 0,
            shownKeys: ["k1"],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            groups: [group("a", "b"), group("c", "d")],
            seed: 5,
            refill: 0,
            shownKeys: ["k1"],
            message: "No other equally balanced pairing available.",
          }),
          { status: 200 },
        ),
      );

    render(<FinalizePanel tournamentId="tournament-1" enrolledRosterKey="a,b,c,d" />);

    expect(await screen.findByText(/Balance: Good/)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Lock entrant 1" }));
    await user.click(screen.getByRole("button", { name: "Reshuffle" }));

    expect(await screen.findByText("No other equally balanced pairing available.")).toBeInTheDocument();
    const [, reshuffleCall] = (fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(reshuffleCall[0]).toBe("/api/tournaments/tournament-1/reshuffle");
    const sent = JSON.parse(reshuffleCall[1].body);
    expect(sent.lockedPairs).toEqual([["a", "b"]]);
    expect(sent.seed).toBe(5);
    expect(sent.allowLessBalanced).toBe(false);
  });

  describe("draft draw", () => {
    const preview = () =>
      new Response(
        JSON.stringify({
          groups: [
            {
              avgSkill: 3,
              members: [
                { membershipId: "a", name: "A" },
                { membershipId: "b", name: "B" },
              ],
            },
          ],
        }),
        { status: 200 },
      );

    it("publishes the groups currently on screen for members to see", async () => {
      const fetchMock = fetch as ReturnType<typeof vi.fn>;
      fetchMock
        .mockResolvedValueOnce(preview())
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ publishedAt: "now" }), { status: 200 }),
        );

      render(
        <FinalizePanel tournamentId="tournament-1" enrolledRosterKey="a,b" />,
      );
      await userEvent.setup().click(
        await screen.findByRole("button", { name: "Publish draft to members" }),
      );

      await waitFor(() => expect(refresh).toHaveBeenCalled());
      const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(url).toBe("/api/tournaments/tournament-1/draft-draw");
      expect(init.method).toBe("PUT");
      expect(JSON.parse(String(init.body))).toEqual({ groups: [["a", "b"]] });
    });

    it("offers to update or withdraw a draft that's already published", async () => {
      const fetchMock = fetch as ReturnType<typeof vi.fn>;
      fetchMock
        .mockResolvedValueOnce(preview())
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ publishedAt: null }), { status: 200 }),
        );

      render(
        <FinalizePanel
          tournamentId="tournament-1"
          enrolledRosterKey="a,b"
          draftPublishedAt="2026-10-22T10:00:00.000Z"
        />,
      );
      expect(
        await screen.findByRole("button", {
          name: "Update draft shown to members",
        }),
      ).toBeInTheDocument();

      await userEvent.setup().click(
        screen.getByRole("button", { name: "Withdraw draft" }),
      );

      await waitFor(() => expect(refresh).toHaveBeenCalled());
      const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
      expect(init.method).toBe("DELETE");
    });

    it("tells the admin when the published draft was withdrawn automatically", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(preview());

      render(
        <FinalizePanel
          tournamentId="tournament-1"
          enrolledRosterKey="a,b"
          draftWithdrawn
        />,
      );

      expect(await screen.findByText("Draft draw withdrawn.")).toBeInTheDocument();
      expect(
        screen.getByText(/enrolled players, the tournament settings or the odd-player choice changed/),
      ).toBeInTheDocument();
    });

    it("shows the withdrawn notice even while the odd-player choice is being asked", async () => {
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Odd number of players",
            code: "ODD_STRATEGY_REQUIRED",
            playerCount: 17,
          }),
          { status: 409 },
        ),
      );

      render(
        <FinalizePanel
          tournamentId="tournament-1"
          enrolledRosterKey="a,b"
          draftWithdrawn
        />,
      );

      expect(await screen.findByText("Draft draw withdrawn.")).toBeInTheDocument();
      expect(
        await screen.findByText(/Odd number of players \(17\)/),
      ).toBeInTheDocument();
    });

    it("has no withdrawn notice when there's nothing withdrawn or a draft is live", async () => {
      // A fresh Response per call: a body can only be read once.
      (fetch as ReturnType<typeof vi.fn>).mockImplementation(async () => preview());

      const { unmount } = render(
        <FinalizePanel tournamentId="tournament-1" enrolledRosterKey="a,b" />,
      );
      await screen.findByRole("button", { name: "Publish draft to members" });
      expect(screen.queryByText("Draft draw withdrawn.")).not.toBeInTheDocument();
      unmount();

      render(
        <FinalizePanel
          tournamentId="tournament-1"
          enrolledRosterKey="a,b"
          draftPublishedAt="2026-10-22T10:00:00.000Z"
          draftWithdrawn
        />,
      );
      await screen.findByRole("button", { name: "Update draft shown to members" });
      expect(screen.queryByText("Draft draw withdrawn.")).not.toBeInTheDocument();
    });

    it("shows an error when publishing fails", async () => {
      const fetchMock = fetch as ReturnType<typeof vi.fn>;
      fetchMock
        .mockResolvedValueOnce(preview())
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: "Tournament is not enrolling" }), {
            status: 409,
          }),
        );

      render(
        <FinalizePanel tournamentId="tournament-1" enrolledRosterKey="a,b" />,
      );
      await userEvent.setup().click(
        await screen.findByRole("button", { name: "Publish draft to members" }),
      );

      expect(
        await screen.findByText("Tournament is not enrolling"),
      ).toBeInTheDocument();
      expect(refresh).not.toHaveBeenCalled();
    });
  });
});
