import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TournamentTitleEditor from "./TournamentTitleEditor";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("TournamentTitleEditor", () => {
  it("starts with the current name and saves the new one", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ tournament: { id: "t1", title: "Wednesday Finals" } }), {
        status: 200,
      }),
    );
    render(<TournamentTitleEditor tournamentId="t1" title="October 2026 Tournament" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /rename tournament/i }));
    const input = screen.getByLabelText("Tournament name");
    expect(input).toHaveValue("October 2026 Tournament");
    await user.clear(input);
    await user.type(input, "Wednesday Finals");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/tournaments/t1/title");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ title: "Wednesday Finals" });
  });

  it("shows the server's error and stays open", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ error: "The tournament needs a name" }), { status: 400 }),
    );
    render(<TournamentTitleEditor tournamentId="t1" title="Open" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /rename tournament/i }));
    await user.clear(screen.getByLabelText("Tournament name"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("The tournament needs a name")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Tournament name")).toBeInTheDocument();
  });

  it("cancels without saving", async () => {
    render(<TournamentTitleEditor tournamentId="t1" title="Open" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /rename tournament/i }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /rename tournament/i })).toBeInTheDocument();
  });
});
