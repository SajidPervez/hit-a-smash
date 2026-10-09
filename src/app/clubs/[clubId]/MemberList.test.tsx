import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MemberList, { type MemberListMember } from "./MemberList";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const members: MemberListMember[] = [
  {
    id: "m-ada",
    name: "Ada Smash",
    role: "ADMIN",
    status: "ACTIVE",
    skillLevel: 4,
    skillOverride: null,
    calculatedSkill: 4,
    peerRatingAverage: 4.5,
    peerRatingCount: 2,
  },
  {
    id: "m-bella",
    name: "Bella Rater",
    role: "MEMBER",
    status: "ACTIVE",
    skillLevel: 2,
    skillOverride: null,
    calculatedSkill: 2,
    peerRatingAverage: null,
    peerRatingCount: 0,
  },
  {
    id: "m-cara",
    name: "Cara Rater",
    role: "MEMBER",
    status: "PENDING",
    skillLevel: null,
    skillOverride: null,
    calculatedSkill: null,
    peerRatingAverage: null,
    peerRatingCount: 0,
  },
];

function renderList(overrides: Partial<Parameters<typeof MemberList>[0]> = {}) {
  return render(
    <MemberList
      clubId="club1"
      clubName="Smashville"
      viewerMembershipId="m-ada"
      viewerIsAdmin
      members={members}
      myRatingByMember={{ "m-bella": 3 }}
      enrollmentNoticesByMember={{}}
      {...overrides}
    />,
  );
}

describe("MemberList", () => {
  it("shows club skill as the primary indicator and ratings as secondary", () => {
    renderList();

    const adaRow = screen.getByText("Ada Smash").closest("li")!;
    expect(within(adaRow).getByText(/club skill: 4 — advanced/i)).toBeInTheDocument();
    expect(
      within(adaRow).getByText(/4\.5 average · 2 ratings/),
    ).toBeInTheDocument();

    const bellaRow = screen.getByText("Bella Rater").closest("li")!;
    // Unrated players are never displayed as a zero rating.
    expect(
      within(bellaRow).getByText(/no member ratings yet/i),
    ).toBeInTheDocument();
  });

  it("distinguishes a missing club skill from missing ratings", () => {
    renderList();
    const caraRow = screen.getByText("Cara Rater").closest("li")!;
    expect(
      within(caraRow).getByText(/club skill: not set/i),
    ).toBeInTheDocument();
    expect(
      within(caraRow).getByText(/no member ratings yet/i),
    ).toBeInTheDocument();
    expect(within(caraRow).getByText(/pending setup/i)).toBeInTheDocument();
  });

  it("marks rows whose club skill is an admin override", () => {
    renderList({
      members: members.map((m) =>
        m.id === "m-bella"
          ? { ...m, skillLevel: 5, skillOverride: 5, calculatedSkill: 2 }
          : m,
      ),
    });
    const bellaRow = screen.getByText("Bella Rater").closest("li")!;
    expect(
      within(bellaRow).getByText(/club skill: 5 — competitive/i),
    ).toBeInTheDocument();
    expect(within(bellaRow).getByText("Admin override")).toBeInTheDocument();
    // Other rows have no marker.
    const adaRow = screen.getByText("Ada Smash").closest("li")!;
    expect(within(adaRow).queryByText("Admin override")).not.toBeInTheDocument();
  });

  it("offers Manage skill for other members and keeps self-edits on the Profile", () => {
    const { unmount } = renderList();
    // Admin viewer: Bella's (active) row gets "Manage skill" (override +
    // rating); their own row gets none — self-assessment lives on the
    // Profile; Cara is pending, so nothing is offered for her.
    expect(
      screen.getAllByRole("button", { name: "Manage skill" }),
    ).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Manage skill" }).closest("li"),
    ).toHaveTextContent("Bella Rater");
    unmount();

    // Regular member: they rate other active members with "Rate skill";
    // their own row offers no skill dialog.
    renderList({ viewerMembershipId: "m-bella", viewerIsAdmin: false });
    expect(
      screen.getByRole("button", { name: "Rate skill" }),
    ).toBeInTheDocument(); // Only Ada's row (Cara pending, self excluded)
    expect(
      screen.queryByRole("button", { name: "Manage skill" }),
    ).not.toBeInTheDocument();
    const bellaRow = screen.getByText("Bella Rater").closest("li")!;
    expect(
      within(bellaRow).queryByRole("button", { name: /skill/i }),
    ).not.toBeInTheDocument();
  });

  it("hides the ⋯ menu from non-admins", () => {
    renderList({ viewerMembershipId: "m-bella", viewerIsAdmin: false });
    expect(
      screen.queryByRole("button", { name: /more actions for/i }),
    ).not.toBeInTheDocument();
  });

  it("searches by player name and shows a no-match empty state", async () => {
    renderList();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Search players"), "bella");
    expect(screen.getByText("Bella Rater").closest("li")).toBeInTheDocument();
    expect(screen.queryByText("Ada Smash")).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Search players"));
    await user.type(screen.getByLabelText("Search players"), "zzz");
    expect(screen.getByText(/no players match/i)).toBeInTheDocument();
  });

  it("filters to players without a club skill", async () => {
    renderList();
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("Filter members"));
    await user.click(await screen.findByRole("option", { name: /skill not set/i }));

    expect(screen.getByText("Cara Rater").closest("li")).toBeInTheDocument();
    expect(screen.queryByText("Ada Smash")).not.toBeInTheDocument();
  });

  it("explains when no players are missing a skill level", async () => {
    renderList({
      members: members.map((m) =>
        m.id === "m-cara" ? { ...m, status: "ACTIVE", skillLevel: 3 } : m,
      ),
    });
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("Filter members"));
    await user.click(await screen.findByRole("option", { name: /skill not set/i }));

    expect(
      screen.getByText(/every member has a club skill set/i),
    ).toBeInTheDocument();
  });

  it("sorts by club skill with unrated players last", async () => {
    renderList();
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("Sort members"));
    await user.click(await screen.findByRole("option", { name: "Club skill" }));

    const names = screen
      .getAllByText(/club skill:|pending setup/i)
      .map((el) => el.closest("li")!.querySelector("span")!.textContent);
    expect(names[0]).toContain("Ada Smash");
    expect(names[1]).toContain("Bella Rater");
    expect(names[2]).toContain("Cara Rater");
  });
});