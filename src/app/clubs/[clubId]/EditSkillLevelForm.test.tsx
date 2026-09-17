import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EditSkillLevelForm from "./EditSkillLevelForm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("EditSkillLevelForm", () => {
  it("submits the chosen skill level and refreshes on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ membership: { id: "mem1", skillLevel: 5 } }),
    });

    render(<EditSkillLevelForm membershipId="mem1" currentSkillLevel={3} />);
    const user = userEvent.setup();

    await user.click(screen.getByLabelText(/skill level/i));
    await user.click(await screen.findByRole("option", { name: "5" }));
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/memberships/mem1/skill-level",
      expect.objectContaining({ method: "PATCH" }),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({ skillLevel: 5 });
  });

  it("shows an error message when the update fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "You do not have access to this membership" }),
    });

    render(<EditSkillLevelForm membershipId="mem1" currentSkillLevel={3} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      await screen.findByText(/you do not have access/i),
    ).toBeInTheDocument();
  });
});
