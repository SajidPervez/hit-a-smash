import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import TypewriterText from "./TypewriterText";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("TypewriterText", () => {
  it("types the full text after the animation elapses", () => {
    const { container } = render(<TypewriterText text="hello world" />);

    const typed = () =>
      container.querySelector("span[aria-hidden='true']")?.textContent;
    expect(typed()).toBe("");
    // Screen readers get the full sentence immediately.
    expect(
      screen.getByText("hello world", { selector: ".sr-only" }),
    ).toBeInTheDocument();

    advance(11 * 35);

    expect(typed()).toBe("hello world");
  });

  it("shows a blinking caret only while typing", () => {
    const { container } = render(<TypewriterText text="abc" />);

    expect(container.querySelector("span.animate-pulse")).not.toBeNull();

    advance(4 * 35);

    expect(container.querySelector("span.animate-pulse")).toBeNull();
  });
});
