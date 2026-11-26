import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProfilePage from "./page";

const mocks = vi.hoisted(() => ({
  getCurrentUserFromCookies: vi.fn(),
  listClubsForUser: vi.fn(),
  getClubLeaderboard: vi.fn(),
  listConnectedAgents: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/server/mcp/connections", () => ({
  listConnectedAgents: mocks.listConnectedAgents,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "hitasmash.test" }),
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

const activeMembership = {
  id: "club-1",
  name: "Smashville",
  membershipId: "membership-1",
  role: "MEMBER",
  status: "ACTIVE",
  // Effective club skill — what tournaments seed on.
  skillLevel: 4,
  // The player's own baseline — what the self-assessment control edits.
  selfSkillLevel: 2,
  skillOverride: null,
};

describe("ProfilePage", () => {
  beforeEach(() => {
    mocks.getCurrentUserFromCookies.mockResolvedValue({
      id: "user-1",
      name: "Ana",
      email: "ana@example.com",
      activeClubId: "club-1",
    });
    mocks.listClubsForUser.mockResolvedValue([activeMembership]);
    mocks.getClubLeaderboard.mockResolvedValue([]);
    mocks.listConnectedAgents.mockResolvedValue([]);
    mocks.refresh.mockClear();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("tells the person how to connect an agent when none are connected", async () => {
    render(await ProfilePage());

    expect(screen.getByText(/connected agents \(0\)/i)).toBeInTheDocument();
    expect(screen.getByText(/none connected/i)).toBeInTheDocument();
    expect(screen.getByText("https://hitasmash.test/mcp")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^disconnect/i }),
    ).not.toBeInTheDocument();
  });

  it("lists connected agents with what each can do", async () => {
    mocks.listConnectedAgents.mockResolvedValue([
      {
        clientId: "mcp_1",
        clientName: "Claude",
        scopes: ["read", "write"],
        lastActiveAt: new Date("2026-11-26T03:00:00Z"),
      },
      {
        clientId: "mcp_2",
        clientName: "ChatGPT",
        scopes: ["read"],
        lastActiveAt: new Date("2026-11-20T03:00:00Z"),
      },
    ]);
    render(await ProfilePage());

    expect(screen.getByText(/connected agents \(2\)/i)).toBeInTheDocument();
    expect(screen.getByText("Can make changes")).toBeInTheDocument();
    expect(screen.getByText("Read only")).toBeInTheDocument();
    expect(screen.getByText(/last active 26 nov 2026/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Disconnect Claude" }),
    ).toBeInTheDocument();
  });

  it("renders the self-assessment editor and the read-only club skill", async () => {
    render(await ProfilePage());
    const user = userEvent.setup();

    expect(
      screen.getByText("Update your self-assessment"),
    ).toBeInTheDocument();
    // The effective club skill is displayed separately, read-only.
    const clubSkillValue = screen.getByText("4 — Advanced");
    expect(clubSkillValue.closest("p")).toHaveTextContent(/club skill:/i);

    await user.click(screen.getByText("Update your self-assessment"));
    // Initialized from the saved self-assessment, not the effective skill.
    expect(screen.getByLabelText(/your self-assessment/i)).toHaveTextContent(
      "2",
    );
  });

  it("saves the self-assessment through the skill-level endpoint", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ membership: { skillLevel: 3 } }),
    });
    render(await ProfilePage());
    const user = userEvent.setup();

    await user.click(screen.getByText("Update your self-assessment"));
    await user.click(screen.getByLabelText(/your self-assessment/i));
    await user.click(await screen.findByRole("option", { name: "3" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(fetch).toHaveBeenCalledWith(
      "/api/memberships/membership-1/skill-level",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("marks an active admin override without letting the player clear it", async () => {
    mocks.listClubsForUser.mockResolvedValue([
      { ...activeMembership, skillOverride: 5, skillLevel: 5 },
    ]);
    render(await ProfilePage());

    const membershipItem = screen
      .getByText("Smashville")
      .closest("li")!;
    expect(
      within(membershipItem).getByText("Admin override"),
    ).toBeInTheDocument();
    // No override-clearing control exists on the profile — that's admin-only.
    expect(
      within(membershipItem).queryByRole("button", { name: /clear override/i }),
    ).not.toBeInTheDocument();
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
        selfSkillLevel: null,
        skillOverride: null,
      },
    ]);

    render(await ProfilePage());

    expect(
      screen.queryByText("Update your self-assessment"),
    ).not.toBeInTheDocument();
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