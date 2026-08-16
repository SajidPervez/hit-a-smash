import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RemoveMemberButton from "./RemoveMemberButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("RemoveMemberButton", () => {
  it("removes the member and refreshes on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ membership: { id: "mem1", status: "REMOVED" } }),
    });

    render(<RemoveMemberButton clubId="club1" membershipId="mem1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /remove/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs/club1/memberships/mem1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("shows an error message when removal fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Only a club admin can do this" }),
    });

    render(<RemoveMemberButton clubId="club1" membershipId="mem1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /remove/i }));

    expect(
      await screen.findByText(/only a club admin can do this/i),
    ).toBeInTheDocument();
  });
});
