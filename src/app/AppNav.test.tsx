import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AppNav from "./AppNav";

const push = vi.fn();
const refresh = vi.fn();
let pathname = "/";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push, refresh }),
}));

describe("AppNav", () => {
  beforeEach(() => {
    pathname = "/";
    push.mockClear();
    refresh.mockClear();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("orders Home, Tournaments, Activity, Matches, Clubs, and Profile in the main nav", () => {
    render(<AppNav activeClubId="club-1" />);
    const main = screen.getByRole("navigation", { name: "Main" });
    const links = within(main)
      .getAllByRole("link")
      .map((link) => link.textContent);

    expect(links).toEqual([
      "HOME",
      "TOURNAMENTS",
      "ACTIVITY",
      "MATCHES",
      "CLUBS",
      "PROFILE",
    ]);
    expect(within(main).getByRole("link", { name: "TOURNAMENTS" })).toHaveAttribute(
      "href",
      "/clubs/club-1/tournaments",
    );
    expect(within(main).getByRole("link", { name: "ACTIVITY" })).toHaveAttribute(
      "href",
      "/clubs/club-1/activity",
    );
    expect(within(main).getByRole("link", { name: "MATCHES" })).toHaveAttribute(
      "href",
      "/matches",
    );
  });

  it("renders a mobile bottom bar with primary tabs and a More menu", async () => {
    const user = userEvent.setup();
    render(<AppNav activeClubId="club-1" />);

    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(
      within(mobile)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["HOME", "MATCHES", "ACTIVITY"]);
    expect(within(mobile).getByRole("link", { name: "HOME" })).toHaveAttribute(
      "href",
      "/",
    );

    await user.click(
      within(mobile).getByRole("button", { name: "More navigation" }),
    );
    const menu = await screen.findByRole("menu");
    for (const [label, href] of [
      ["TOURNAMENTS", "/clubs/club-1/tournaments"],
      ["CLUBS", "/clubs"],
      ["PROFILE", "/profile"],
    ] as const) {
      expect(within(menu).getByRole("menuitem", { name: label })).toHaveAttribute(
        "href",
        href,
      );
    }
  });

  it("marks Matches active for a nested match route in both navs", () => {
    pathname = "/clubs/club-1/tournaments/tournament-1/matches/match-1/live";
    render(<AppNav activeClubId="club-1" />);

    const main = screen.getByRole("navigation", { name: "Main" });
    expect(within(main).getByRole("link", { name: "MATCHES" })).toHaveClass(
      "active",
    );
    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(
      within(mobile).getByRole("link", { name: "MATCHES" }),
    ).toHaveClass("text-primary");
  });

  it("switches the active club from the club-switcher menu", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    render(
      <AppNav
        activeClubId="club-1"
        clubs={[
          { id: "club-1", name: "Smashville" },
          { id: "club-2", name: "Dropshot" },
        ]}
      />,
    );

    // Regression guard: the switcher used to nest its menu inside the
    // trigger, which never opened.
    await user.click(screen.getByRole("button", { name: "Switch club" }));
    const menu = await screen.findByRole("menu");
    expect(within(menu).getByText("Smashville")).toBeInTheDocument();

    await user.click(within(menu).getByRole("menuitem", { name: "Dropshot" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/clubs/active", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clubId: "club-2" }),
      }),
    );
    expect(refresh).toHaveBeenCalled();
  });

  it("logs out from the account menu via onClick", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    render(<AppNav activeClubId="club-1" />);
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    // The dropdown mounts asynchronously — wait for the item instead of
    // racing the menu's open animation.
    await user.click(await screen.findByText("Log out"));

    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", {
      method: "POST",
    });
    expect(push).toHaveBeenCalledWith("/");
  });
});