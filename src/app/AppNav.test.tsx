import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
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

  it("orders Home, Tournaments, Activity, Matches, Clubs, and Profile", () => {
    render(<AppNav activeClubId="club-1" />);
    const links = screen.getAllByRole("link").map((link) => link.textContent);

    expect(links).toEqual([
      "HOME",
      "TOURNAMENTS",
      "ACTIVITY",
      "MATCHES",
      "CLUBS",
      "PROFILE",
    ]);
    expect(screen.getByRole("link", { name: "TOURNAMENTS" })).toHaveAttribute(
      "href",
      "/clubs/club-1/tournaments",
    );
    expect(screen.getByRole("link", { name: "ACTIVITY" })).toHaveAttribute(
      "href",
      "/clubs/club-1/activity",
    );
    expect(screen.getByRole("link", { name: "MATCHES" })).toHaveAttribute(
      "href",
      "/matches",
    );
  });

  it("marks Matches active for a nested match route", () => {
    pathname = "/clubs/club-1/tournaments/tournament-1/matches/match-1/live";
    render(<AppNav activeClubId="club-1" />);

    expect(screen.getByRole("link", { name: "MATCHES" })).toHaveClass("active");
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
