import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MatchGamesPanel from "./MatchGamesPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("MatchGamesPanel", () => {
  it("lists already-recorded games", () => {
    render(
      <MatchGamesPanel
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
        games={[{ gameNumber: 1, scoreA: 21, scoreB: 15 }]}
        winnerId={null}
        canRecord={true}
        canCorrect={true}
      />,
    );

    expect(screen.getByText(/game 1 — 21:15/i)).toBeInTheDocument();
  });

  it("records the next game and refreshes on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1" }, game: { gameNumber: 1 } }),
    });

    render(
      <MatchGamesPanel
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
        games={[]}
        winnerId={null}
        canRecord={true}
        canCorrect={true}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /record game 1/i }));

    await user.type(screen.getByLabelText(/ana/i), "21");
    await user.type(screen.getByLabelText(/ben/i), "15");
    await user.click(screen.getByRole("button", { name: /save result/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/matches/m1/games",
      expect.objectContaining({ method: "POST" }),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ scoreA: 21, scoreB: 15 });
  });

  it("does not offer a record form once the match has 3 recorded games", () => {
    render(
      <MatchGamesPanel
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
        games={[
          { gameNumber: 1, scoreA: 21, scoreB: 15 },
          { gameNumber: 2, scoreA: 18, scoreB: 21 },
          { gameNumber: 3, scoreA: 21, scoreB: 19 },
        ]}
        winnerId="e1"
        canRecord={true}
        canCorrect={true}
      />,
    );

    expect(
      screen.queryByRole("button", { name: /save result/i }),
    ).not.toBeInTheDocument();
  });

  it("corrects an already-recorded game via PATCH", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1" } }),
    });

    render(
      <MatchGamesPanel
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
        games={[{ gameNumber: 1, scoreA: 21, scoreB: 15 }]}
        winnerId={null}
        canRecord={true}
        canCorrect={true}
      />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByText(/edit/i));
    const scoreInputs = screen.getAllByLabelText(/ana/i);
    const correctionInput = scoreInputs[scoreInputs.length - 1];
    await user.clear(correctionInput);
    await user.type(correctionInput, "22");
    await user.click(screen.getByRole("button", { name: /save correction/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/matches/m1/games/1",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("shows an error message when a submission is rejected", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Not a valid badminton score" }),
    });

    render(
      <MatchGamesPanel
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
        games={[]}
        winnerId={null}
        canRecord={true}
        canCorrect={true}
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /record game 1/i }));

    await user.type(screen.getByLabelText(/ana/i), "10");
    await user.type(screen.getByLabelText(/ben/i), "10");
    await user.click(screen.getByRole("button", { name: /save result/i }));

    expect(
      await screen.findByText(/not a valid badminton score/i),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
