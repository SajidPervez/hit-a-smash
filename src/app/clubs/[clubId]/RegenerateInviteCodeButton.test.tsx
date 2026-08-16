import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RegenerateInviteCodeButton from "./RegenerateInviteCodeButton";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("RegenerateInviteCodeButton", () => {
  it("regenerates the code and refreshes on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ club: { id: "club1", inviteCode: "NEWCODE" } }),
    });

    render(<RegenerateInviteCodeButton clubId="club1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /regenerate/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs/club1/invite-code",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message when regeneration fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Only a club admin can do this" }),
    });

    render(<RegenerateInviteCodeButton clubId="club1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /regenerate/i }));

    expect(
      await screen.findByText(/only a club admin can do this/i),
    ).toBeInTheDocument();
  });
});
