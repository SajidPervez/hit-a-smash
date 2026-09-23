import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import NavErrorBoundary from "./NavErrorBoundary";

// Silence the expected React error-boundary console noise for these tests.
console.error = vi.fn();

function Boom(): never {
  throw new Error("nav boom");
}

describe("NavErrorBoundary", () => {
  it("keeps the page usable when the nav crashes, offering a retry", () => {
    render(
      <NavErrorBoundary>
        <Boom />
      </NavErrorBoundary>,
    );

    expect(screen.getByText("Navigation hit a snag")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /try again/i }),
    ).toBeInTheDocument();
    // The thrown error message must not leak into the fallback UI.
    expect(screen.queryByText("nav boom")).not.toBeInTheDocument();
  });

  it("renders children normally when nothing throws", () => {
    render(
      <NavErrorBoundary>
        <nav>healthy nav</nav>
      </NavErrorBoundary>,
    );

    expect(screen.getByText("healthy nav")).toBeInTheDocument();
  });
});