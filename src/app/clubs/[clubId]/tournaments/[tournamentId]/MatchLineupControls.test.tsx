import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MatchLineupControls, { type LineupSide } from "./MatchLineupControls";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

const trioSide: LineupSide = {
  entrantId: "e1",
  label: "Ann & Bo & Cy",
  members: [
    { id: "a", name: "Ann" },
    { id: "b", name: "Bo" },
    { id: "c", name: "Cy" },
  ],
  playingIds: ["a", "b"],
  isTrio: true,
  substitutedOutId: null,
};

describe("MatchLineupControls", () => {
  it("shows who plays and who is benched for a rotating trio", () => {
    render(<MatchLineupControls matchId="m1" sides={[trioSide]} reserve={null} />);
    expect(screen.getByText(/playing Ann & Bo/)).toBeInTheDocument();
    expect(screen.getByText(/bench Cy/)).toBeInTheDocument();
  });

  it("offers to undo a substitution and calls the API", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200 }),
    );
    const side: LineupSide = {
      ...trioSide,
      isTrio: false,
      members: trioSide.members.slice(0, 2),
      playingIds: ["a", "r"],
      substitutedOutId: "b",
    };
    render(
      <MatchLineupControls
        matchId="m1"
        sides={[side]}
        reserve={{ id: "r", name: "Rae" }}
      />,
    );
    await userEvent.setup().click(
      screen.getByRole("button", { name: /Undo substitution \(Bo\)/ }),
    );
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("/api/matches/m1/substitution");
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body)).toEqual({ entrantId: "e1" });
    expect(refresh).toHaveBeenCalled();
  });

  it("shows the server's error when a change is refused", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(
      new Response(JSON.stringify({ error: "Match already decided" }), { status: 409 }),
    );
    const side: LineupSide = { ...trioSide, isTrio: false, substitutedOutId: "b" };
    render(
      <MatchLineupControls matchId="m1" sides={[side]} reserve={{ id: "r", name: "Rae" }} />,
    );
    await userEvent.setup().click(
      screen.getByRole("button", { name: /Undo substitution/ }),
    );
    expect(await screen.findByText("Match already decided")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
