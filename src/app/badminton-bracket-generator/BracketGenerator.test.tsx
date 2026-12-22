import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BracketGenerator from "./BracketGenerator";
import { DEFAULT_STATE, EXAMPLE_TEXT } from "@/lib/bracketDraw";

const entries = (el: HTMLElement) =>
  within(el).getAllByRole("listitem").length;

describe("BracketGenerator", () => {
  it("draws the example straight away: 6 pairs make an 8-draw with 2 byes", () => {
    render(<BracketGenerator initial={DEFAULT_STATE} />);

    const bracket = screen.getByRole("region", { name: "Your bracket" });
    expect(within(bracket).getByText("Quarterfinal")).toBeInTheDocument();
    expect(within(bracket).getByText("Final")).toBeInTheDocument();
    expect(within(bracket).getAllByText("Bye")).toHaveLength(2);
    expect(within(bracket).getByText(/8-draw, 2 byes for the top seeds/)).toBeInTheDocument();
    expect(within(bracket).getAllByText("Ana / Ben").length).toBeGreaterThan(0);
    expect(entries(bracket)).toBe(4 + 2 + 1);
  });

  it("updates as names are typed and shows the tournament name", async () => {
    const user = userEvent.setup();
    render(<BracketGenerator initial={{ ...DEFAULT_STATE, text: "" }} />);

    expect(screen.queryByRole("region", { name: "Your bracket" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 2/);

    await user.type(screen.getByLabelText(/Players or pairs/), "Ana{enter}Ben");
    await user.type(screen.getByLabelText(/Tournament name/), "Club night");

    const bracket = screen.getByRole("region", { name: "Your bracket" });
    expect(within(bracket).getByRole("heading", { name: "Club night" })).toBeInTheDocument();
    expect(within(bracket).getByText("Ana")).toBeInTheDocument();
    expect(within(bracket).getByText("Ben")).toBeInTheDocument();
  });

  it("reports an invalid skill instead of drawing", () => {
    render(<BracketGenerator initial={{ ...DEFAULT_STATE, text: "Ana #9\nBen" }} />);

    expect(screen.getByRole("alert")).toHaveTextContent(/1 to 5/);
    expect(screen.queryByRole("region", { name: "Your bracket" })).toBeNull();
    expect(screen.getByRole("button", { name: /Print/ })).toBeDisabled();
  });

  it("seeds by skill when asked", async () => {
    const user = userEvent.setup();
    render(
      <BracketGenerator
        initial={{ ...DEFAULT_STATE, text: "Low #1\nHigh #5\nMid #3\nTop #5" }}
      />,
    );

    await user.click(screen.getByRole("radio", { name: /By skill/ }));

    const bracket = screen.getByRole("region", { name: "Your bracket" });
    expect(within(bracket).getByText(/Seeded by skill level/)).toBeInTheDocument();
    // Seeds 1 and 2 are the level-5 entries, so the 4-draw pairs seed 4 ("Low")
    // with one of them and seed 3 ("Mid") with the other.
    const lowMatch = within(bracket).getByText("Low").closest("li")!;
    const midMatch = within(bracket).getByText("Mid").closest("li")!;
    expect(lowMatch).not.toBe(midMatch);
    expect(lowMatch).toHaveTextContent(/High|Top/);
    expect(midMatch).toHaveTextContent(/High|Top/);
  });

  it("copies a share link that holds the draw", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<BracketGenerator initial={{ ...DEFAULT_STATE, title: "Night" }} />);

    await user.click(screen.getByRole("button", { name: /Copy share link/ }));

    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    const url = new URL(writeText.mock.calls[0][0]);
    expect(url.searchParams.get("t")).toBe("Night");
    expect(url.searchParams.get("n")).toBe(EXAMPLE_TEXT);
    expect(url.searchParams.get("m")).toBe("listed");
  });
});
