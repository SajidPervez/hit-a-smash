import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import SiteFooter from "./SiteFooter";

describe("SiteFooter", () => {
  it("shows a heart followed by the word badminton", () => {
    render(<SiteFooter />);

    const footer = screen.getByText("badminton").closest("footer");
    expect(footer).not.toBeNull();
    expect(footer?.querySelector("svg")).not.toBeNull();
  });

  it("links to the free tool and the guide only when asked to (signed-out visitors)", () => {
    const { rerender } = render(<SiteFooter />);
    expect(
      screen.queryByRole("link", { name: "Free badminton bracket generator" }),
    ).toBeNull();
    expect(
      screen.queryByRole("link", { name: "How to run a badminton tournament" }),
    ).toBeNull();

    rerender(<SiteFooter showPublicLinks />);
    expect(
      screen.getByRole("link", { name: "Free badminton bracket generator" }),
    ).toHaveAttribute("href", "/badminton-bracket-generator");
    expect(
      screen.getByRole("link", { name: "How to run a badminton tournament" }),
    ).toHaveAttribute("href", "/how-to-run-a-badminton-tournament");
  });

  it("keeps a quiet feedback trigger below the wordmark", () => {
    render(<SiteFooter userEmail={null} />);

    const trigger = screen.getByRole("button", { name: /send feedback/i });
    expect(trigger).not.toBeNull();
    // The trigger is styled quieter than the footer's default text, while still
    // holding 4.5:1 WCAG AA contrast (/85 — see the contrast audit in the UX plan).
    expect(trigger.className).toContain("text-muted-foreground/85");
  });
});
