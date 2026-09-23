import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ErrorPage from "./error";

describe("app error boundary", () => {
  it("shows a friendly fallback with the error digest and recovers via retry", async () => {
    const retry = vi.fn();
    const user = userEvent.setup();
    const error = Object.assign(new Error("boom"), { digest: "abc123" });
    render(<ErrorPage error={error} retry={retry} />);

    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByText(/Error ID: abc123/)).toBeInTheDocument();
    // Server errors arrive with a generic message; the message itself must
    // not leak to the UI.
    expect(screen.queryByText("boom")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /try again/i }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("omits the error ID when there is no digest", () => {
    render(<ErrorPage error={new Error("boom")} retry={() => {}} />);

    expect(screen.queryByText(/Error ID:/i)).not.toBeInTheDocument();
  });
});