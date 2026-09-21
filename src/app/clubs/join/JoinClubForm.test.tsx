import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import JoinClubForm from "./JoinClubForm";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("JoinClubForm", () => {
  it("joins a club, refreshes server components, and redirects to onboarding for the new pending membership", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({
        membership: { id: "mem-1", clubId: "club-1", status: "PENDING" },
      }),
    });

    render(<JoinClubForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/invite code/i), "ABC123");
    await user.click(screen.getByRole("button", { name: /join club/i }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/onboarding/mem-1"),
    );
    // The layout nav lists the user's clubs — it must re-fetch to show the
    // newly joined one.
    expect(refresh).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs/join",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message for an invalid invite code", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "No club found for invite code: XXXXXX" }),
    });

    render(<JoinClubForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/invite code/i), "XXXXXX");
    await user.click(screen.getByRole("button", { name: /join club/i }));

    expect(
      await screen.findByText(/no club found for invite code/i),
    ).toBeInTheDocument();
  });
});
