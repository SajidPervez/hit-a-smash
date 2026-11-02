import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HeldScoreGate from "./HeldScoreGate";
import ScoreEntryForm from "./ScoreEntryForm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

const reason = "Gray Whitfield's other match (Court 1) hasn't been scored yet.";

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("HeldScoreGate", () => {
  it("says who the match is waiting on, and hides the score entry", () => {
    render(
      <HeldScoreGate reason={reason} canOverride={false}>
        <button>Record score</button>
      </HeldScoreGate>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Waiting. Gray Whitfield's other match (Court 1) hasn't been scored yet. Score that match first.",
    );
    expect(screen.queryByRole("button", { name: "Record score" })).not.toBeInTheDocument();
  });

  it("offers no way round it to someone who isn't an admin", () => {
    render(
      <HeldScoreGate reason={reason} canOverride={false}>
        <button>Record score</button>
      </HeldScoreGate>,
    );
    expect(screen.queryByRole("button", { name: /enter score anyway/i })).not.toBeInTheDocument();
  });

  it("lets an admin open the score entry after choosing to enter anyway", async () => {
    render(
      <HeldScoreGate reason={reason} canOverride>
        <button>Record score</button>
      </HeldScoreGate>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /enter score anyway/i }));

    expect(screen.getByRole("button", { name: "Record score" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("makes the score form it holds send the override, and no other form does", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1", winnerId: "e1" } }),
    });
    render(
      <HeldScoreGate reason={reason} canOverride>
        <ScoreEntryForm matchId="m1" entrantAName="Ana" entrantBName="Ben" />
      </HeldScoreGate>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /enter score anyway/i }));
    await user.click(screen.getByRole("button", { name: /record score/i }));
    await user.type(screen.getByLabelText(/ana/i), "21");
    await user.type(screen.getByLabelText(/ben/i), "15");
    await user.click(screen.getByRole("button", { name: /save result/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ scoreA: 21, scoreB: 15, overrideHold: true });
  });

  it("a score form outside any gate sends no override", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1", winnerId: "e1" } }),
    });
    render(<ScoreEntryForm matchId="m1" entrantAName="Ana" entrantBName="Ben" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /record score/i }));
    await user.type(screen.getByLabelText(/ana/i), "21");
    await user.type(screen.getByLabelText(/ben/i), "15");
    await user.click(screen.getByRole("button", { name: /save result/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ scoreA: 21, scoreB: 15 });
  });
});
