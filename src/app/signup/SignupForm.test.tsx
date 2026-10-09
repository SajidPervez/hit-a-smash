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
  // Server-minted render timestamp (the real pages pass Date.now()); old
  // enough to pass the hidden-captcha timing check in these tests.
  const FORM_ISSUED_AT = Date.now() - 30_000;

  it("submits the form, refreshes server components, and redirects home", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ user: { id: "1", name: "Ana" } }),
    });

    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
    // The root layout renders the nav from the session cookie — without
    // this the freshly signed-in user sees no nav until a manual reload.
    expect(refresh).toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/signup",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body,
    );
    expect(body).toMatchObject({ website: "" });
    expect(body.formIssuedAt).toBe(FORM_ISSUED_AT);
  });

  it("renders the hidden-captcha fields out of sight and out of the tab order", () => {
    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);

    const honeypot = document.querySelector('input[name="website"]');
    expect(honeypot).not.toBeNull();
    // Invisible to people (CSS-hidden wrapper), not focusable, and marked
    // aria-hidden so assistive tech skips it — but present in the DOM for
    // bots that blindly fill every input.
    expect(honeypot!.closest("div")!.className).toContain("hidden");
    expect(honeypot!.getAttribute("tabindex")).toBe("-1");
    const wrapper = honeypot!.closest('div[aria-hidden="true"]');
    expect(wrapper).not.toBeNull();
    expect(
      document.querySelector('input[name="formIssuedAt"]'),
    ).toHaveValue(String(FORM_ISSUED_AT));
  });

  it("shows an error message when signup fails", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Email already in use" }),
    });

    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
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

    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/clubs/join"));
  });

  it("carries the next param through to the log in link", () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });

    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);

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

    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.click(screen.getByRole("button", { name: /sign up/i }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/"));
  });

  it("shows live password requirements that check off while typing", async () => {
    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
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
    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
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
    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);

    expect(
      screen.queryByRole("list", { name: /password requirements/i }),
    ).not.toBeInTheDocument();
  });

  it("switches to passwordless signup keeping the entered email and name", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ sent: true }),
    });

    render(
      <SignupForm
        formIssuedAt={FORM_ISSUED_AT}
        magicLink={{ enabled: true, formIssuedAt: FORM_ISSUED_AT }}
      />,
    );
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/name/i), "Ana");
    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: /email me a sign-in link instead/i }),
    );

    // The name and password fields are gone in passwordless mode; the email
    // survives the switch.
    expect(screen.queryByLabelText(/name/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toHaveValue("ana@example.com");

    await user.click(
      screen.getByRole("button", { name: "Email me a sign-in link" }),
    );

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => String(c[0]).includes("/api/auth/magic-link/request"),
    );
    const body = JSON.parse(call![1].body);
    expect(body).toMatchObject({ email: "ana@example.com", website: "" });
    expect(Number.isFinite(body.formIssuedAt)).toBe(true);

    expect(await screen.findByText(/check your inbox/i)).toBeInTheDocument();
    expect(screen.getByText(/ana@example\.com/)).toBeInTheDocument();
  });

  it("hides the passwordless toggle when magic links aren't enabled", () => {
    render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);

    expect(
      screen.queryByRole("button", { name: /email me a sign-in link/i }),
    ).not.toBeInTheDocument();
  });

  it("renders the Turnstile container only when a site key is provided", () => {
    const { unmount } = render(<SignupForm formIssuedAt={FORM_ISSUED_AT} />);
    expect(
      document.querySelector('[aria-label="Spam protection"]'),
    ).not.toBeInTheDocument();
    unmount();

    render(
      <SignupForm formIssuedAt={FORM_ISSUED_AT} turnstileSiteKey="site-key" />,
    );
    expect(
      document.querySelector('[aria-label="Spam protection"]'),
    ).toBeInTheDocument();
  });
});
