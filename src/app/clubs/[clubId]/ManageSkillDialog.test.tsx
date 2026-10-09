import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ManageSkillDialog from "./ManageSkillDialog";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const baseProps = {
  membershipId: "m1",
  memberName: "Bella Rater",
  calculatedSkill: null as number | null,
  skillOverride: null as number | null,
  enrollmentNotices: [],
};

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /manage skill|rate skill/i }));
  await screen.findByRole("dialog");
}

describe("ManageSkillDialog", () => {
  it("shows both sections for an admin rating another member", async () => {
    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate
        clubSkill={4}
        calculatedSkill={4}
        skillOverride={null}
        myRating={3}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    expect(screen.getByText("Club skill")).toBeInTheDocument();
    expect(screen.getByText("Your rating")).toBeInTheDocument();
    expect(
      screen.getByText(/current club skill:/i),
    ).toHaveTextContent("4 — Advanced");
    expect(screen.getByText(/current rating:/i)).toHaveTextContent(
      "3 of 5 · Intermediate",
    );
    // The explanation names the calculated level and the override rule.
    expect(
      screen.getByText(/club skill uses the calculated level/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/unless an admin override is set/i),
    ).toBeInTheDocument();
  });

  it("marks an active override and offers Clear override", async () => {
    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate={false}
        clubSkill={5}
        calculatedSkill={4}
        skillOverride={5}
        myRating={null}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    expect(screen.getByText("Admin override")).toBeInTheDocument();
    expect(
      screen.getByText(/calculated level without override: 4 — advanced/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Clear override" }),
    ).toBeInTheDocument();
  });

  it("clears the override and switches the draft to the calculated level", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate={false}
        clubSkill={5}
        calculatedSkill={4}
        skillOverride={5}
        myRating={null}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Clear override" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/memberships/m1/skill-override",
        { method: "DELETE" },
      ),
    );
    expect(await screen.findByText(/override cleared/i)).toBeInTheDocument();
    // The level selector now shows the calculated value for context.
    expect(screen.getByText(/current club skill:/i)).toHaveTextContent(
      "4 — Advanced",
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("saves club skill and your rating with separate actions", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate
        clubSkill={4}
        calculatedSkill={4}
        skillOverride={null}
        myRating={3}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Save club skill" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/memberships/m1/skill-level",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(await screen.findByText("Club skill saved")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Update rating" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/memberships/m1/skill-ratings",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    expect(await screen.findByText("Rating saved")).toBeInTheDocument();
  });

  it("shows only the rating section for a regular member rating someone else", async () => {
    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Rate skill"
        canManageClubSkill={false}
        canRate
        clubSkill={2}
        myRating={null}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    expect(screen.queryByText("Club skill")).not.toBeInTheDocument();
    expect(screen.getByText(/current rating:/i)).toHaveTextContent(
      "Not rated yet",
    );
    expect(
      screen.getByRole("button", { name: "Submit rating" }),
    ).toBeInTheDocument();
  });

  it("never offers a rating section when canRate is false (self rows render no dialog at all)", async () => {
    render(
      <ManageSkillDialog
        {...baseProps}
        memberName="Ada Smash"
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate={false}
        clubSkill={3}
        myRating={null}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    expect(screen.getByText("Club skill")).toBeInTheDocument();
    expect(screen.queryByText("Your rating")).not.toBeInTheDocument();
  });

  it("labels an existing rating as Update rating and a new one as Submit rating", async () => {
    const { unmount } = render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Rate skill"
        canManageClubSkill={false}
        canRate
        clubSkill={2}
        myRating={2}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);
    expect(
      screen.getByRole("button", { name: "Update rating" }),
    ).toBeInTheDocument();
    unmount();

    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Rate skill"
        canManageClubSkill={false}
        canRate
        clubSkill={2}
        myRating={null}
      />,
    );
    await openDialog(user);
    expect(
      screen.getByRole("button", { name: "Submit rating" }),
    ).toBeInTheDocument();
  });

  it("preserves the entered value and shows an error when the save fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Skill level must be an integer between 1 and 5" }),
    });

    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate={false}
        clubSkill={3}
        myRating={null}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    await user.click(screen.getByRole("button", { name: "Save club skill" }));

    expect(
      await screen.findByText(/skill level must be an integer/i),
    ).toBeInTheDocument();
    // Draft value survives the failed request.
    expect(screen.getByText(/current club skill:/i)).toHaveTextContent(
      "3 — Intermediate",
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows the tournament snapshot notice for drawn tournaments", async () => {
    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate={false}
        clubSkill={3}
        myRating={null}
        enrollmentNotices={[
          { title: "Spring Open", drawGenerated: true },
        ]}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    expect(
      screen.getByText(
        /existing tournament draws and teams will keep their original skill values/i,
      ),
    ).toBeInTheDocument();
  });

  it("tells the admin the next draw will use the updated skill pre-draw", async () => {
    render(
      <ManageSkillDialog
        {...baseProps}
        triggerLabel="Manage skill"
        canManageClubSkill
        canRate={false}
        clubSkill={3}
        myRating={null}
        enrollmentNotices={[
          { title: "Spring Open", drawGenerated: false },
        ]}
      />,
    );
    const user = userEvent.setup();
    await openDialog(user);

    expect(
      screen.getByText(/is still enrolling — its draw will use the updated club skill/i),
    ).toBeInTheDocument();
  });
});