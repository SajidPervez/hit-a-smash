import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ThemeToggle from "./ThemeToggle";

const theme = vi.hoisted(() => ({
  resolvedTheme: "dark" as string | undefined,
  setTheme: vi.fn(),
}));

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: theme.resolvedTheme, setTheme: theme.setTheme }),
}));

describe("ThemeToggle", () => {
  beforeEach(() => {
    theme.resolvedTheme = "dark";
    theme.setTheme.mockClear();
  });

  it("offers the light theme while dark, and switches to it", async () => {
    render(<ThemeToggle />);

    await userEvent.click(screen.getByRole("button", { name: "Switch to light theme" }));

    expect(theme.setTheme).toHaveBeenCalledWith("light");
  });

  it("offers the dark theme while light, and switches to it", async () => {
    theme.resolvedTheme = "light";
    render(<ThemeToggle />);

    await userEvent.click(screen.getByRole("button", { name: "Switch to dark theme" }));

    expect(theme.setTheme).toHaveBeenCalledWith("dark");
  });

  it("is a large enough tap target for a phone", () => {
    render(<ThemeToggle />);

    expect(screen.getByRole("button").className).toContain("min-h-11");
    expect(screen.getByRole("button").className).toContain("min-w-11");
  });
});
