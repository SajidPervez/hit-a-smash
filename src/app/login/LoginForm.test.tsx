import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LoginForm from "./LoginForm";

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

describe("LoginForm", () => {
  it("submits credentials and redirects home on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error message on invalid credentials", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      text: async () => JSON.stringify({ error: "Invalid email or password" }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid email or password");
    expect(push).not.toHaveBeenCalled();
  });

  it("shows a fallback error when a failed response has no JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("", { status: 500 }));

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    expect(await screen.findByText("Could not log in")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("redirects to the next param on success when one is provided", async () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/join"));
  });

  it("carries the next param through to the sign up link", () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });

    render(<LoginForm />);

    expect(screen.getByRole("link", { name: /sign up/i })).toHaveAttribute(
      "href",
      "/signup?next=%2Fclubs%2Fjoin",
    );
  });

  it("redirects home instead of following an external next param", async () => {
    searchParams = new URLSearchParams({ next: "https://evil.example" });
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText(/password/i), "password123");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("hides the magic-link form when it isn't enabled", () => {
    render(<LoginForm />);

    expect(
      screen.queryByRole("button", { name: /email me a sign-in link/i }),
    ).not.toBeInTheDocument();
  });

  it("shows the magic-link form when enabled and renders only Google socially", () => {
    render(
      <LoginForm
        social={{ google: true }}
        magicLink={{ enabled: true, formIssuedAt: Date.now() }}
      />,
    );

    expect(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/facebook/i)).not.toBeInTheDocument();
    expect(screen.getByText(/google/i)).toBeInTheDocument();
  });
});
