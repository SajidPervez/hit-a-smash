import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AppNav, { switchClubPath } from "./AppNav";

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
    ).toEqual(["HOME", "MATCHES", "TOURNAMENTS", "CLUBS"]);
    expect(within(mobile).getByRole("link", { name: "HOME" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(within(mobile).getByRole("link", { name: "TOURNAMENTS" })).toHaveAttribute(
      "href",
      "/clubs/club-1/tournaments",
    );
    expect(within(mobile).getByRole("link", { name: "CLUBS" })).toHaveAttribute(
      "href",
      "/clubs",
    );

    await user.click(
      within(mobile).getByRole("button", { name: "More navigation" }),
    );
    const menu = await screen.findByRole("menu");
    expect(
      within(menu).getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["ACTIVITY", "PROFILE"]);
    for (const [label, href] of [
      ["ACTIVITY", "/clubs/club-1/activity"],
      ["PROFILE", "/profile"],
    ] as const) {
      expect(within(menu).getByRole("menuitem", { name: label })).toHaveAttribute(
        "href",
        href,
      );
    }
  });

  it("shows the new-activity dot on the mobile More button, and again beside Activity in it", async () => {
    const user = userEvent.setup();
    render(<AppNav activeClubId="club-1" hasFreshActivity />);
    const mobile = screen.getByRole("navigation", { name: "Mobile" });

    const more = within(mobile).getByRole("button", { name: "More navigation" });
    expect(within(more).getByLabelText("New activity")).toBeInTheDocument();

    await user.click(more);
    const menu = await screen.findByRole("menu");
    expect(
      within(within(menu).getByRole("menuitem", { name: /ACTIVITY/ })).getByLabelText(
        "New activity",
      ),
    ).toBeInTheDocument();
  });

  it("shows no new-activity dot on mobile when nothing is new", () => {
    render(<AppNav activeClubId="club-1" />);
    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(within(mobile).queryByLabelText("New activity")).not.toBeInTheDocument();
  });

  it("highlights More when the current page lives in it", () => {
    pathname = "/clubs/club-1/activity";
    render(<AppNav activeClubId="club-1" />);
    const mobile = screen.getByRole("navigation", { name: "Mobile" });
    expect(
      within(mobile).getByRole("button", { name: "More navigation" }),
    ).toHaveClass("text-primary");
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

  it("navigates to the new club's tournaments when switching on a tournaments page", async () => {
    pathname = "/clubs/club-1/tournaments";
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

    await user.click(screen.getByRole("button", { name: "Switch club" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Dropshot" }),
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/club-2/tournaments"));
    // The shared layout must re-render too, or the nav keeps showing the old
    // club while the page shows the new one.
    expect(refresh).toHaveBeenCalled();
  });

  it("follows the user on club HQ, activity, and leaderboard pages", async () => {
    pathname = "/clubs/club-1/activity";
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

    await user.click(screen.getByRole("button", { name: "Switch club" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Dropshot" }),
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/club-2/activity"));
  });

  it("collapses a deep tournament route to the new club's section root", async () => {
    // The tournament belongs to the old club; its bracket has no meaning
    // under the new club, so land on the section root instead of a 404.
    pathname = "/clubs/club-1/tournaments/tournament-9/bracket";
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

    await user.click(screen.getByRole("button", { name: "Switch club" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Dropshot" }),
    );

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/club-2/tournaments"));
  });

  it("refreshes without navigating when the current page is not club-scoped", async () => {
    pathname = "/matches";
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

    await user.click(screen.getByRole("button", { name: "Switch club" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Dropshot" }),
    );

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });

  it("resyncs with a refresh when the switch request fails", async () => {
    pathname = "/clubs/club-1/tournaments";
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403 });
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

    await user.click(screen.getByRole("button", { name: "Switch club" }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Dropshot" }),
    );

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });

  describe("switchClubPath", () => {
    it("rewrites the club segment of club-scoped paths", () => {
      expect(switchClubPath("/clubs/a", "a", "b")).toBe("/clubs/b");
      expect(switchClubPath("/clubs/a/tournaments", "a", "b")).toBe(
        "/clubs/b/tournaments",
      );
      expect(switchClubPath("/clubs/a/activity", "a", "b")).toBe(
        "/clubs/b/activity",
      );
      expect(switchClubPath("/clubs/a/leaderboard", "a", "b")).toBe(
        "/clubs/b/leaderboard",
      );
    });

    it("collapses deeper routes to the section root of the new club", () => {
      expect(
        switchClubPath("/clubs/a/tournaments/t1", "a", "b"),
      ).toBe("/clubs/b/tournaments");
      expect(
        switchClubPath("/clubs/a/tournaments/t1/matches/m2/live", "a", "b"),
      ).toBe("/clubs/b/tournaments");
    });

    it("drops unknown sections and returns null for unrelated paths", () => {
      expect(switchClubPath("/clubs/a/unknown-section", "a", "b")).toBe(
        "/clubs/b",
      );
      expect(switchClubPath("/matches", "a", "b")).toBeNull();
      expect(switchClubPath("/clubs/other-club", "a", "b")).toBeNull();
      // Guard against a prefix-only match: /clubs/abc must not match /clubs/ab.
      expect(switchClubPath("/clubs/abc/tournaments", "ab", "b")).toBeNull();
    });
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