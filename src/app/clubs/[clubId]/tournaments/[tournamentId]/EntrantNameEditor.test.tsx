import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EntrantNameEditor from "./EntrantNameEditor";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("EntrantNameEditor", () => {
  it("offers to name an unnamed team and saves the name", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ entrant: { id: "e1", name: "Net Ninjas" } }), { status: 200 }),
    );
    render(<EntrantNameEditor entrantId="e1" name={null} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /name your team/i }));
    await user.type(screen.getByLabelText("Team name"), "Net Ninjas");
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/entrants/e1/name");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({ name: "Net Ninjas" });
  });

  it("limits the input to 30 characters", async () => {
    render(<EntrantNameEditor entrantId="e1" name={null} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /name your team/i }));

    expect(screen.getByLabelText("Team name")).toHaveAttribute("maxlength", "30");
  });

  it("shows the server's error, such as a name that is taken", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(
        JSON.stringify({ error: 'Another team in this tournament is already called "Net Ninjas"' }),
        { status: 409 },
      ),
    );
    render(<EntrantNameEditor entrantId="e1" name={null} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /name your team/i }));
    await user.type(screen.getByLabelText("Team name"), "Net Ninjas");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/already called "Net Ninjas"/)).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("renames, and removes the name, for a team that already has one", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ entrant: { id: "e1", name: null } }), { status: 200 }),
    );
    render(<EntrantNameEditor entrantId="e1" name="Net Ninjas" />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /rename team/i }));
    expect(screen.getByLabelText("Team name")).toHaveValue("Net Ninjas");
    await user.click(screen.getByRole("button", { name: "Remove name" }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ name: null });
  });
});
