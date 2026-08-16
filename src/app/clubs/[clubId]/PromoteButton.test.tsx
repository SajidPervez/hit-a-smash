import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PromoteButton from "./PromoteButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("PromoteButton", () => {
  it("promotes the member and refreshes on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ membership: { id: "mem1", role: "ADMIN" } }),
    });

    render(<PromoteButton clubId="club1" membershipId="mem1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /promote to admin/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs/club1/memberships/mem1/promote",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message when promotion fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Only a club admin can do this" }),
    });

    render(<PromoteButton clubId="club1" membershipId="mem1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /promote to admin/i }));

    expect(
      await screen.findByText(/only a club admin can do this/i),
    ).toBeInTheDocument();
  });
});
