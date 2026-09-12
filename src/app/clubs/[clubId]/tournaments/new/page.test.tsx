import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import NewTournamentForm from "./NewTournamentForm";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

function renderForm(activeMemberCount = 16) {
  return render(
    <NewTournamentForm
      clubId="club-1"
      activeMemberCount={activeMemberCount}
    />,
  );
}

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

    renderForm();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith("/clubs/club-1/tournaments/t-1"),
    );
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("/api/clubs/club-1/tournaments");
    expect(JSON.parse(init.body)).toMatchObject({
      format: "SINGLES",
      title: expect.stringMatching(/^[A-Z][a-z]+ \d{4} Tournament$/),
    });
  });

  it("includes teamSize when the TEAM format is selected", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { id: "t-2" } }),
    });

    renderForm();
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: "TEAM" }));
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

  it("includes structure and knockoutCutoff when GROUP_KNOCKOUT is selected", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { id: "t-3" } }),
    });

    renderForm();
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: "GROUP + KNOCKOUT" }));
    await user.click(screen.getByRole("radio", { name: "8" }));
    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toMatchObject({
      format: "SINGLES",
      structure: "GROUP_KNOCKOUT",
      knockoutCutoff: 8,
    });
  });

  it("limits group knockout cutoffs to the active roster capacity", async () => {
    renderForm(6);
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: "DOUBLES" }));
    await user.click(screen.getByRole("radio", { name: "GROUP + KNOCKOUT" }));

    expect(screen.getByRole("radio", { name: "2" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "4" })).not.toBeInTheDocument();
    expect(screen.getByText(/supports up to 3 entrants/)).toBeInTheDocument();
    expect(screen.getByText(/requires at least/i)).toBeInTheDocument();
  });

  it("omits structure and knockoutCutoff for the default SINGLE_ELIMINATION structure", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ tournament: { id: "t-4" } }),
    });

    renderForm();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const body = JSON.parse(init.body);
    expect(body.structure).toBeUndefined();
    expect(body.knockoutCutoff).toBeUndefined();
  });

  it("shows an error message when creation fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Club has 3 active member(s)" }),
    });

    renderForm();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    expect(
      await screen.findByText(/club has 3 active member/i),
    ).toBeInTheDocument();
  });

  it("shows a useful error when the server returns an empty error response", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response("", { status: 500 }),
    );

    renderForm();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /create tournament/i }));

    expect(
      await screen.findByText(/server returned an error/i),
    ).toBeInTheDocument();
  });
});
