import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ScoreEntryForm from "./ScoreEntryForm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("ScoreEntryForm", () => {
  it("submits both scores and refreshes the page on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1", winnerId: "e1" } }),
    });

    render(
      <ScoreEntryForm
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
      />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /record score/i }));

    await user.type(screen.getByLabelText(/ana/i), "21");
    await user.type(screen.getByLabelText(/ben/i), "15");
    await user.click(screen.getByRole("button", { name: /save result/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/matches/m1/result",
      expect.objectContaining({ method: "POST" }),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ scoreA: 21, scoreB: 15 });
  });

  it("shows an error message when the submission is rejected", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Scores can't be equal; a match must have a winner" }),
    });

    render(
      <ScoreEntryForm matchId="m1" entrantAName="Ana" entrantBName="Ben" />,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /record score/i }));

    await user.type(screen.getByLabelText(/ana/i), "10");
    await user.type(screen.getByLabelText(/ben/i), "10");
    await user.click(screen.getByRole("button", { name: /save result/i }));

    expect(
      await screen.findByText(/scores can't be equal/i),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
  it("hides score inputs until Record score is triggered", () => {
    render(
      <ScoreEntryForm matchId="m1" entrantAName="Ana" entrantBName="Ben" />,
    );

    expect(screen.queryByLabelText(/ana/i)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /record score/i }),
    ).toBeInTheDocument();
  });


  it("in correct mode, prefills the current score and PATCHes instead of POSTing", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1", winnerId: "e2" } }),
    });

    render(
      <ScoreEntryForm
        matchId="m1"
        entrantAName="Ana"
        entrantBName="Ben"
        mode="correct"
        initialScoreA={21}
        initialScoreB={15}
      />,
    );

    expect(screen.getByLabelText(/ana/i)).toHaveValue(21);
    expect(screen.getByLabelText(/ben/i)).toHaveValue(15);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /save correction/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/matches/m1/result",
      expect.objectContaining({ method: "PATCH" }),
    );
  });
});
