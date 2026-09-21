import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProfilePage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  getClubLeaderboard: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/server/auth/serverSession", () => ({
  getCurrentUserFromCookies: mocks.getCurrentUserFromCookies,
}));
vi.mock("@/server/membership/membershipService", () => ({
  listClubsForUser: mocks.listClubsForUser,
}));
vi.mock("@/server/leaderboard/leaderboardService", () => ({
  getClubLeaderboard: mocks.getClubLeaderboard,
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  useRouter: () => ({ refresh: mocks.refresh }),
}));

describe("ProfilePage", () => {
  beforeEach(() => {
    mocks.getCurrentUserFromCookies.mockResolvedValue({
      id: "user-1",
      name: "Ana",
      email: "ana@example.com",
      activeClubId: "club-1",
    });
    mocks.listClubsForUser.mockResolvedValue([
      {
        id: "club-1",
        name: "Smashville",
        membershipId: "membership-1",
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
      },
    ]);
    mocks.getClubLeaderboard.mockResolvedValue([]);
    mocks.refresh.mockClear();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("renders the self-service skill editor for an active membership", async () => {
    render(await ProfilePage());
    const user = userEvent.setup();

    expect(
      screen.getByText("Update skill level"),
    ).toBeInTheDocument();

    await user.click(screen.getByText("Update skill level"));
    expect(screen.getByLabelText(/skill level/i)).toHaveTextContent("3");
  });

  it("saves the player's own skill level", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ membership: { skillLevel: 5 } }),
    });
    render(await ProfilePage());
    const user = userEvent.setup();

    await user.click(screen.getByText("Update skill level"));
    await user.click(screen.getByLabelText(/skill level/i));
    await user.click(await screen.findByRole("option", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(fetch).toHaveBeenCalledWith(
      "/api/memberships/membership-1/skill-level",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("does not offer editing for a pending membership", async () => {
    mocks.listClubsForUser.mockResolvedValue([
      {
        id: "club-1",
        name: "Smashville",
        membershipId: "membership-1",
        role: "MEMBER",
        status: "PENDING",
        skillLevel: null,
      },
    ]);

    render(await ProfilePage());

    expect(screen.queryByText("Update skill level")).not.toBeInTheDocument();
  });

  it("opens a profile editor prefilled with the current name and email", async () => {
    render(await ProfilePage());
    const user = userEvent.setup();

    expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();

    await user.click(screen.getByText("Edit profile"));

    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@example.com");
  });

  it("saves profile edits through the user profile API", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { name: "Ana Lee" } }),
    });
    render(await ProfilePage());
    const user = userEvent.setup();

    await user.click(screen.getByText("Edit profile"));
    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Ana Lee");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(fetch).toHaveBeenCalledWith(
      "/api/user/profile",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });
});
