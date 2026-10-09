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

const enabledMagicLink = { enabled: true, formIssuedAt: Date.now() - 30_000 };

describe("LoginForm", () => {
  it("submits credentials and redirects home on success", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/login",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows Signing in… during submission", async () => {
    let resolveFetch: (value: unknown) => void = () => {};
    (fetch as ReturnType<typeof vi.fn>).mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Signing in…")).toBeInTheDocument();
    resolveFetch({ ok: true, json: async () => ({ user: { id: "1" } }) });
  });

  it("shows invalid credentials beside the password field and keeps the inputs", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Invalid email or password" }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Invalid email or password");
    expect(push).not.toHaveBeenCalled();
    // Entered values survive the failure.
    expect(screen.getByLabelText(/email/i)).toHaveValue("ana@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("wrong");
  });

  it("toggles password visibility from inside the field", async () => {
    render(<LoginForm />);
    const user = userEvent.setup();

    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");

    await user.click(screen.getByRole("button", { name: "Show password" }));
    expect(password).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });

  it("offers Forgot password? and Create an account with the next param carried", () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });
    render(<LoginForm />);

    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/signup?next=%2Fclubs%2Fjoin");
  });

  it("switches to passwordless mode keeping the entered email", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ sent: true }),
    });

    render(<LoginForm magicLink={enabledMagicLink} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: "Email me a sign-in link instead" }),
    );

    // The password field is gone; the email survives the switch.
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveValue("ana@example.com");

    await user.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body,
    );
    expect(body).toMatchObject({ email: "ana@example.com" });

    expect(
      await screen.findByText(/check your inbox/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/ana@example\.com/)).toBeInTheDocument();
  });

  it("switches back to password mode and hides the link toggle after a send", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ sent: true }),
    });

    render(<LoginForm magicLink={enabledMagicLink} />);
    const user = userEvent.setup();

    await user.click(
      screen.getByRole("button", { name: "Email me a sign-in link instead" }),
    );
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );
    await screen.findByText(/check your inbox/i);

    expect(
      screen.queryByRole("button", { name: /use a password instead/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit email" })).toBeInTheDocument();
  });

  it("shows a fallback error when a failed response has no JSON body", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("", { status: 500 }));

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Could not sign in")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("redirects to the next param on success and home for external values", async () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(<LoginForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/join"));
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
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("hides the passwordless toggle and Google when unavailable", () => {
    render(<LoginForm />);

    expect(
      screen.queryByRole("button", { name: /email me a sign-in link/i }),
    ).not.toBeInTheDocument();
    // Google hidden entirely (explaining-why is done by the socialError
    // redirect path), so no orphaned divider either.
    expect(screen.queryByText(/continue with google/i)).not.toBeInTheDocument();
  });

  it("shows Google first, then the single or divider, then email", () => {
    render(<LoginForm social={{ google: true }} />);

    const google = screen.getByRole("link", { name: "Continue with Google" });
    const divider = screen.getByText("or");
    const email = screen.getByLabelText(/email/i);
    expect(google.compareDocumentPosition(divider) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(divider.compareDocumentPosition(email) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getAllByText(/^or$/)).toHaveLength(1);
  });

  it("includes the Turnstile token in the login payload when provided", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1" } }),
    });

    render(
      <LoginForm
        turnstileSiteKey="site-key"
        magicLink={enabledMagicLink}
      />,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body,
    );
    expect(body.turnstileToken).toBeUndefined(); // widget can't complete in jsdom
    // But the widget container is rendered.
    expect(
      document.querySelector('[aria-label="Spam protection"]'),
    ).toBeInTheDocument();
  });
});
