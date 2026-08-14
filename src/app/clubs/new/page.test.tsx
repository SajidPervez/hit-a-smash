import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NewClubPage from "./page";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("NewClubPage", () => {
  it("creates a club and redirects to its dashboard", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({
        club: { id: "club-1", name: "Smashville", inviteCode: "ABC123" },
        membership: { role: "ADMIN" },
      }),
    });

    render(<NewClubPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/club name/i), "Smashville");
    await user.click(screen.getByRole("button", { name: /create club/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/club-1"));
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message when creation fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Authentication required" }),
    });

    render(<NewClubPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/club name/i), "Smashville");
    await user.click(screen.getByRole("button", { name: /create club/i }));

    expect(
      await screen.findByText(/authentication required/i),
    ).toBeInTheDocument();
  });
});
