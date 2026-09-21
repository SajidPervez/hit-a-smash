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
});
