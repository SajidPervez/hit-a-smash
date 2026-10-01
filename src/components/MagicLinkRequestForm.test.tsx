import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MagicLinkRequestForm from "./MagicLinkRequestForm";

let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => searchParams,
}));

beforeEach(() => {
  searchParams = new URLSearchParams();
  vi.stubGlobal("fetch", vi.fn());
});

describe("MagicLinkRequestForm", () => {
  it("posts the email plus hidden-captcha fields and shows the check-your-inbox state", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ sent: true }),
    });

    render(<MagicLinkRequestForm formIssuedAt={Date.now() - 30_000} />);
    const user = userEvent.setup();

    await user.type(
      screen.getByLabelText(/email/i),
      "ana@example.com",
    );
    await user.click(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    );

    await waitFor(() =>
      expect(
        screen.getByText(/check your inbox/i),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(/ana@example\.com/)).toBeInTheDocument();

    expect(fetch).toHaveBeenCalledWith(
      "/api/auth/magic-link/request",
      expect.objectContaining({ method: "POST" }),
    );
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body,
    );
    expect(body).toMatchObject({
      email: "ana@example.com",
      website: "",
    });
    expect(Number.isFinite(body.formIssuedAt)).toBe(true);
  });

  it("renders the dev link the API returns when email isn't configured", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({
        sent: false,
        devLink: "http://localhost:3000/api/auth/magic-link/verify?token=abc",
        message: "Email delivery isn't configured",
      }),
    });

    render(<MagicLinkRequestForm formIssuedAt={Date.now() - 30_000} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    );

    const devAnchor = await screen.findByRole("link", {
      name: /open the sign-in link/i,
    });
    expect(devAnchor).toHaveAttribute(
      "href",
      "http://localhost:3000/api/auth/magic-link/verify?token=abc",
    );
  });

  it("shows the API error message on failure", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: false,
      json: async () => ({ error: "Too many authentication attempts" }),
    });

    render(<MagicLinkRequestForm formIssuedAt={Date.now() - 30_000} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    );

    expect(
      await screen.findByText(/too many authentication attempts/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/check your inbox/i)).not.toBeInTheDocument();
  });

  it("carries the next param through to the request", async () => {
    searchParams = new URLSearchParams({ next: "/clubs/join" });
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ sent: true }),
    });

    render(<MagicLinkRequestForm formIssuedAt={Date.now() - 30_000} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    );

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const body = JSON.parse(
      (fetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body,
    );
    expect(body.next).toBe("/clubs/join");
  });

  it("offers a way back to the form after the success state", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ sent: true }),
    });

    render(<MagicLinkRequestForm formIssuedAt={Date.now() - 30_000} />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/email/i), "ana@example.com");
    await user.click(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    );
    await screen.findByText(/check your inbox/i);

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(
      screen.getByRole("button", { name: /email me a sign-in link/i }),
    ).toBeInTheDocument();
  });
});
