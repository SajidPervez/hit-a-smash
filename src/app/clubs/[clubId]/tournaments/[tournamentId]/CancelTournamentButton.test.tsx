import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CancelTournamentButton from "./CancelTournamentButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("CancelTournamentButton", () => {
  it("requires a second click to confirm before cancelling", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { id: "t1", status: "CANCELLED" } }),
    });

    render(<CancelTournamentButton tournamentId="t1" />);
    const user = userEvent.setup();

    await user.click(
      screen.getByRole("button", { name: /cancel tournament/i }),
    );
    expect(fetch).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /confirm cancel/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/tournaments/t1/cancel",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message when cancellation fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Only a club admin can cancel a tournament" }),
    });

    render(<CancelTournamentButton tournamentId="t1" />);
    const user = userEvent.setup();

    await user.click(
      screen.getByRole("button", { name: /cancel tournament/i }),
    );
    await user.click(screen.getByRole("button", { name: /confirm cancel/i }));

    expect(
      await screen.findByText(/only a club admin can cancel/i),
    ).toBeInTheDocument();
  });
});
