import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import WelcomeTour from "./WelcomeTour";

function anchor(name: string) {
  const el = document.createElement("div");
  el.setAttribute("data-tour-anchor", name);
  document.body.appendChild(el);
  return el;
}

// The tour resolves its steps and measures anchors in rAF callbacks, so the
// tooltip appears a frame after render — await it before interacting.
async function nextButton() {
  return screen.findByRole("button", { name: "Next" });
}

beforeEach(() => {
  document.body.innerHTML = "";
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
  // jsdom has no scrollIntoView implementation.
  Element.prototype.scrollIntoView = vi.fn();
});

describe("WelcomeTour", () => {
  it("walks the admin through invite code, tournaments, then members", async () => {
    anchor("invite-code");
    anchor("tournaments");
    anchor("members");
    const user = userEvent.setup();

    const { unmount } = render(<WelcomeTour role="ADMIN" />);

    expect(
      await screen.findByText("Your invite code lives here"),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 of 3/i)).toBeInTheDocument();

    await user.click(await nextButton());
    expect(
      await screen.findByText("Tournaments start here"),
    ).toBeInTheDocument();

    await user.click(await nextButton());
    expect(
      await screen.findByText("Members and skill levels"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/user/tour-complete",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => {
      expect(
        screen.queryByText("Members and skill levels"),
      ).not.toBeInTheDocument();
    });
    unmount();
  });

  it("shows member steps instead of admin steps for a member", async () => {
    anchor("members");
    anchor("tournaments");
    const user = userEvent.setup();

    render(<WelcomeTour role="MEMBER" />);

    expect(await screen.findByText("You're all set")).toBeInTheDocument();
    await user.click(await nextButton());
    expect(
      await screen.findByText("Where tournaments live"),
    ).toBeInTheDocument();
  });

  it("drops steps whose anchor is missing and shortens the tour", async () => {
    anchor("members");
    anchor("tournaments");
    const user = userEvent.setup();

    render(<WelcomeTour role="ADMIN" />);

    // The invite-code anchor is absent, so the tour starts at tournaments.
    expect(
      await screen.findByText("Tournaments start here"),
    ).toBeInTheDocument();
    expect(screen.getByText(/1 of 2/i)).toBeInTheDocument();

    await user.click(await nextButton());
    expect(
      await screen.findByText("Members and skill levels"),
    ).toBeInTheDocument();
  });

  it("finishes immediately when no anchors exist at all", async () => {
    render(<WelcomeTour role="ADMIN" />);

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/user/tour-complete",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });
});
