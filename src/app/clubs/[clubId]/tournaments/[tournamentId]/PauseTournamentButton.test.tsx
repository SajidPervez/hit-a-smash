import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PauseTournamentButton from "./PauseTournamentButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("PauseTournamentButton", () => {
  it("requires confirmation and refreshes after pausing", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { status: "PAUSED" } }),
    });
    render(<PauseTournamentButton tournamentId="t1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Pause tournament" }));
    expect(fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm pause" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/tournaments/t1/pause",
      expect.objectContaining({ method: "POST" }),
    );
  });
});
