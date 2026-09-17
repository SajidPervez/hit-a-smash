import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ForfeitButton from "./ForfeitButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("ForfeitButton", () => {
  it("requires a confirm step before submitting", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1", winnerId: "e2" } }),
    });

    render(
      <ForfeitButton
        matchId="m1"
        entrantAId="e1"
        entrantAName="Ana"
        entrantBId="e2"
        entrantBName="Ben"
      />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /^forfeit$/i }));
    expect(fetch).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /confirm forfeit/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/matches/m1/forfeit",
      expect.objectContaining({ method: "POST" }),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ forfeitingEntrantId: "e1" });
  });

  it("submits the selected entrant, not always entrant A", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ match: { id: "m1", winnerId: "e1" } }),
    });

    render(
      <ForfeitButton
        matchId="m1"
        entrantAId="e1"
        entrantAName="Ana"
        entrantBId="e2"
        entrantBName="Ben"
      />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByLabelText(/forfeiting entrant/i));
    await user.click(await screen.findByRole("option", { name: "Ben" }));
    await user.click(screen.getByRole("button", { name: /^forfeit$/i }));
    await user.click(screen.getByRole("button", { name: /confirm forfeit/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ forfeitingEntrantId: "e2" });
  });

  it("never mind cancels without submitting", async () => {
    render(
      <ForfeitButton
        matchId="m1"
        entrantAId="e1"
        entrantAName="Ana"
        entrantBId="e2"
        entrantBName="Ben"
      />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /^forfeit$/i }));
    await user.click(screen.getByRole("button", { name: /never mind/i }));

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^forfeit$/i })).toBeInTheDocument();
  });

  it("shows an error message when the submission is rejected", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Match m1 already has a recorded result" }),
    });

    render(
      <ForfeitButton
        matchId="m1"
        entrantAId="e1"
        entrantAName="Ana"
        entrantBId="e2"
        entrantBName="Ben"
      />,
    );
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /^forfeit$/i }));
    await user.click(screen.getByRole("button", { name: /confirm forfeit/i }));

    expect(
      await screen.findByText(/already has a recorded result/i),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
