import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MemberActionsMenu from "./MemberActionsMenu";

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
  clubId: "club1",
  clubName: "Smashville",
  membershipId: "m-bella",
  memberName: "Bella Rater",
};

describe("MemberActionsMenu", () => {
  it("renders nothing when there are no permitted actions", () => {
    const { container } = render(
      <MemberActionsMenu {...baseProps} canPromote={false} canRemove={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("promotes via the explicit Make admin label", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    render(<MemberActionsMenu {...baseProps} canPromote canRemove={false} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /more actions for bella/i }));
    await user.click(await screen.findByRole("menuitem", { name: "Make admin" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/clubs/club1/memberships/m-bella/promote",
        { method: "POST" },
      ),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("confirms removal with the player's name before deleting", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
    render(<MemberActionsMenu {...baseProps} canPromote={false} canRemove />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /more actions for bella/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove from club" }),
    );

    // Nothing is deleted until the confirmation names the player.
    expect(fetch).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/remove bella rater from smashville\?/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/match results and tournament records are kept/i),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /remove from club/i }),
    );

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/clubs/club1/memberships/m-bella",
        { method: "DELETE" },
      ),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("does not delete when the removal is cancelled", async () => {
    render(<MemberActionsMenu {...baseProps} canPromote={false} canRemove />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /more actions for bella/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove from club" }),
    );
    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(fetch).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the confirmation open with the server error when removal fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Admins can't be removed or leave a club in this version" }),
    });
    render(<MemberActionsMenu {...baseProps} canPromote={false} canRemove />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /more actions for bella/i }));
    await user.click(
      await screen.findByRole("menuitem", { name: "Remove from club" }),
    );
    await user.click(
      await screen.findByRole("button", { name: /remove from club/i }),
    );

    expect(
      await screen.findByText(/admins can't be removed/i),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});