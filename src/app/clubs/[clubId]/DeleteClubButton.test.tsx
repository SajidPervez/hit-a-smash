import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import DeleteClubButton from "./DeleteClubButton";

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

describe("DeleteClubButton", () => {
  it("requires a second click to confirm before deleting", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ hard: true }),
    });

    render(<DeleteClubButton clubId="club1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /delete club/i }));
    expect(fetch).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: /confirm delete/i }),
    );

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/clubs/club1",
      expect.objectContaining({ method: "DELETE" }),
    );
    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("shows an error message when deletion fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Only a club admin can do this" }),
    });

    render(<DeleteClubButton clubId="club1" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /delete club/i }));
    await user.click(
      screen.getByRole("button", { name: /confirm delete/i }),
    );

    expect(
      await screen.findByText(/only a club admin can do this/i),
    ).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });
});
