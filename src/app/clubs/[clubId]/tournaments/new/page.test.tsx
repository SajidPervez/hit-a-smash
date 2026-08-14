import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NewTournamentPage from "./page";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ clubId: "club-1" }),
}));

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("NewTournamentPage", () => {
  it("creates a singles tournament and redirects to its bracket", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { id: "t-1" } }),
    });

    render(<NewTournamentPage />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/clubs/club-1/tournaments/t-1"),
    );
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("/api/clubs/club-1/tournaments");
    expect(JSON.parse(init.body)).toMatchObject({ format: "SINGLES" });
  });

  it("includes teamSize when the TEAM format is selected", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { id: "t-2" } }),
    });

    render(<NewTournamentPage />);
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText(/format/i), "TEAM");
    await user.clear(screen.getByLabelText(/team size/i));
    await user.type(screen.getByLabelText(/team size/i), "3");
    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toMatchObject({
      format: "TEAM",
      teamSize: 3,
    });
  });

  it("shows an error message when creation fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Club has 3 active member(s)" }),
    });

    render(<NewTournamentPage />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    expect(
      await screen.findByText(/club has 3 active member/i),
    ).toBeInTheDocument();
  });
});
