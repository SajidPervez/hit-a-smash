import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import OnboardingPage from "./page";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useParams: () => ({ membershipId: "mem-1" }),
}));

beforeEach(() => {
  push.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("OnboardingPage", () => {
  it("submits the chosen skill level and redirects to the club dashboard", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({
        membership: { id: "mem-1", clubId: "club-1", status: "ACTIVE" },
      }),
    });

    render(<OnboardingPage />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: /intermediate/i }));
    await user.click(screen.getByRole("button", { name: /finish/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/club-1"));
    expect(fetch).toHaveBeenCalledWith(
      "/api/onboarding",
      expect.objectContaining({ method: "POST" }),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toMatchObject({ membershipId: "mem-1" });
  });

  it("shows an error message when submission fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "You do not have access to this membership" }),
    });

    render(<OnboardingPage />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("radio", { name: /beginner/i }));
    await user.click(screen.getByRole("button", { name: /finish/i }));

    expect(
      await screen.findByText(/you do not have access/i),
    ).toBeInTheDocument();
  });

  it("keeps the radio group controlled from first render", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    try {
      render(<OnboardingPage />);
      const user = userEvent.setup();

      await user.click(screen.getByRole("radio", { name: /intermediate/i }));

      const uncontrolledWarning = consoleError.mock.calls.find((args) =>
        args.some(
          (arg) =>
            typeof arg === "string" && arg.includes("uncontrolled"),
        ),
      );
      expect(uncontrolledWarning).toBeUndefined();
    } finally {
      consoleError.mockRestore();
    }
  });
});
