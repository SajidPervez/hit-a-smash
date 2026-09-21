import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EditProfileForm from "./EditProfileForm";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

beforeEach(() => {
  refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn());
});

describe("EditProfileForm", () => {
  it("renders the current name and email", () => {
    render(<EditProfileForm name="Ana" email="ana@example.com" />);

    expect(screen.getByLabelText("Name")).toHaveValue("Ana");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@example.com");
  });

  it("hides the password field until the email changes", async () => {
    render(<EditProfileForm name="Ana" email="ana@example.com" />);
    const user = userEvent.setup();

    expect(
      screen.queryByLabelText("Current password"),
    ).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "new@example.com");

    expect(screen.getByLabelText("Current password")).toBeInTheDocument();
  });

  it("saves a name-only change without sending a password", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { name: "Ana Lee" } }),
    });
    render(<EditProfileForm name="Ana" email="ana@example.com" />);
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText("Name"));
    await user.type(screen.getByLabelText("Name"), "Ana Lee");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledWith(
      "/api/user/profile",
      expect.objectContaining({ method: "PATCH" }),
    );
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      name: "Ana Lee",
      email: "ana@example.com",
    });
  });

  it("sends the current password when the email changes", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { email: "new@example.com" } }),
    });
    render(<EditProfileForm name="Ana" email="ana@example.com" />);
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "new@example.com");
    await user.type(screen.getByLabelText("Current password"), "password123");
    await user.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      name: "Ana",
      email: "new@example.com",
      currentPassword: "password123",
    });
  });

  it("shows an error message when the update fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Current password is incorrect" }),
    });
    render(<EditProfileForm name="Ana" email="ana@example.com" />);
    const user = userEvent.setup();

    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "new@example.com");
    await user.type(screen.getByLabelText("Current password"), "wrong");
    await user.click(screen.getByRole("button", { name: /save/i }));

    expect(
      await screen.findByText(/current password is incorrect/i),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });
});
