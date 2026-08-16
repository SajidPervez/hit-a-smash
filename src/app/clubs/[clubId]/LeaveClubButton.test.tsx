import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LeaveClubButton from "./LeaveClubButton";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("LeaveClubButton", () => {
  it("leaves the club and redirects home on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ membership: { id: "mem1", status: "REMOVED" } }),
    });

    render(<LeaveClubButton clubId="club1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /leave club/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs/club1/leave",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message when leaving fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({
        error: "Admins can't be removed or leave a club in this version",
      }),
    });

    render(<LeaveClubButton clubId="club1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /leave club/i }));

    expect(await screen.findByText(/admins can't be removed/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
