import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SignupForm from "./SignupForm";

const push = vi.fn();
const refresh = vi.fn();
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  useSearchParams: () => searchParams,
}));
// next/image needs width/height for the statically imported png, which vitest
// resolves to a plain string (the real build attaches dimensions). Render a
// plain placeholder so the form itself is what's under test.
vi.mock("next/image", () => ({
  default: (props: Record<string, unknown>) => (
    <div data-testid="next-image" {...props} />
  ),
}));

beforeEach(() => {
  push.mockClear();
  refresh.mockClear();
  searchParams = new URLSearchParams();
  vi.stubGlobal("fetch", vi.fn());
});

describe("SignupForm", () => {
  it("submits the form, refreshes server components, and redirects home", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1", name: "Ana" } }),
    });

    render(<SignupForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    // The root layout renders the nav from the session cookie — without
    // this the freshly signed-in user sees no nav until a manual reload.
    expect(refresh).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/signup",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message when signup fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Email already in use" }),
    });

    render(<SignupForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    expect(await screen.findByText(/email already in use/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("redirects to the next param on success when one is provided", async () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1", name: "Ana" } }),
    });

    render(<SignupForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/join"));
  });

  it("carries the next param through to the log in link", () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });

    render(<SignupForm />);

    expect(screen.getByRole("link", { name: /log in/i })).toHaveAttribute(
      "href",
      "/login?next=%2Fclubs%2Fjoin",
    );
  });

  it("redirects home instead of following an external next param", async () => {
    searchParams = new URLSearchParams({ next: "https://evil.example" });
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(<SignupForm />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("shows live password requirements that check off while typing", async () => {
    render(<SignupForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Password"), "abcdefgh");

    const requirements = within(
      screen.getByRole("list", { name: /password requirements/i }),
    ).getAllByRole("listitem");
    expect(requirements[0]).toHaveAttribute("data-met", "true");
    expect(requirements[1]).toHaveAttribute("data-met", "false");

    await user.type(screen.getByLabelText("Password"), "1");

    expect(requirements[0]).toHaveAttribute("data-met", "true");
    expect(requirements[1]).toHaveAttribute("data-met", "true");
  });

  it("blocks submit with a weak password and explains why", async () => {
    render(<SignupForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Name"), "Ana");
    await user.type(screen.getByLabelText("Email"), "ana@example.com");
    // Long enough, but no number in it.
    await user.type(screen.getByLabelText("Password"), "abcdefgh");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    expect(
      await screen.findByText(
        /at least 8 characters and include both letters and numbers/i,
      ),
    ).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("hides the requirements hint until the password field has input", () => {
    render(<SignupForm />);

    expect(
      screen.queryByRole("list", { name: /password requirements/i }),
    ).not.toBeInTheDocument();
  });
});
