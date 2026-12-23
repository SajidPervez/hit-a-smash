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

    const bracket = screen.getByRole("region", { name: "Your draw" });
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

    expect(screen.queryByRole("region", { name: "Your draw" })).toBeNull();
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 2/);

    await user.type(screen.getByLabelText(/Players or pairs/), "Ana{enter}Ben");
    await user.type(screen.getByLabelText(/Tournament name/), "Club night");

    const bracket = screen.getByRole("region", { name: "Your draw" });
    expect(within(bracket).getByRole("heading", { name: "Club night" })).toBeInTheDocument();
    expect(within(bracket).getByText("Ana")).toBeInTheDocument();
    expect(within(bracket).getByText("Ben")).toBeInTheDocument();
  });

  it("treats #9 as part of the name, and reports a skill with no name", () => {
    const { unmount } = render(
      <BracketGenerator initial={{ ...DEFAULT_STATE, text: "Court #9\nBen" }} />,
    );
    const draw = screen.getByRole("region", { name: "Your draw" });
    expect(within(draw).getByText("Court #9")).toBeInTheDocument();
    unmount();

    render(<BracketGenerator initial={{ ...DEFAULT_STATE, text: "#3\nBen" }} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/name before the skill/);
    expect(screen.queryByRole("region", { name: "Your draw" })).toBeNull();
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

    const bracket = screen.getByRole("region", { name: "Your draw" });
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

  it("makes a group stage that feeds a knockout", async () => {
    const user = userEvent.setup();
    render(<BracketGenerator initial={DEFAULT_STATE} />);

    await user.click(screen.getByRole("radio", { name: /Group stage, then knockout/ }));

    const draw = screen.getByRole("region", { name: "Your draw" });
    expect(within(draw).getByText("Group A")).toBeInTheDocument();
    expect(within(draw).getByText("Group B")).toBeInTheDocument();
    expect(within(draw).getByText(/2 groups, top 2 of each go through/)).toBeInTheDocument();
    // 6 entries in 2 groups of 3: each group has 3 matches over 3 rounds, one entry resting each round.
    expect(within(draw).getAllByText(/has a rest/)).toHaveLength(6);
    const knockout = within(draw).getByRole("region", { name: "Knockout" });
    expect(within(knockout).getByText("Semifinal")).toBeInTheDocument();
    expect(within(knockout).getAllByText("Winner Group A").length).toBeGreaterThan(0);
    expect(within(knockout).getAllByText("Runner-up Group B").length).toBeGreaterThan(0);
    expect(within(draw).getByText(/Rank each group by wins/)).toBeInTheDocument();
  });

  it("explains when there are too few entries for groups", async () => {
    const user = userEvent.setup();
    render(<BracketGenerator initial={{ ...DEFAULT_STATE, text: "A\nB\nC\nD\nE" }} />);

    await user.click(screen.getByRole("radio", { name: /Group stage, then knockout/ }));

    expect(screen.getByRole("alert")).toHaveTextContent(/at least 6 entries/);
    expect(screen.queryByRole("region", { name: "Your draw" })).toBeNull();
  });

  it("switches the semifinals and final to best of 3 and adds three score boxes", async () => {
    const user = userEvent.setup();
    render(<BracketGenerator initial={{ ...DEFAULT_STATE, text: "A\nB\nC\nD" }} />);

    const draw = () => screen.getByRole("region", { name: "Your draw" });
    expect(draw().querySelectorAll('[data-games="3"]')).toHaveLength(0);
    // A 4-draw has no earlier rounds, so there is only one knockout setting.
    expect(screen.queryByLabelText("Knockout rounds before the semifinals")).toBeNull();

    await user.selectOptions(screen.getByLabelText("Semifinals and final"), "3");

    // 2 semifinals + 1 final, two rows each.
    expect(draw().querySelectorAll('[data-games="3"]')).toHaveLength(6);
    expect(within(draw()).getAllByText(/best of 3/)).toHaveLength(2);
  });

  it("offers a separate setting for rounds before the semifinals in bigger draws", async () => {
    const user = userEvent.setup();
    render(<BracketGenerator initial={DEFAULT_STATE} />);

    await user.selectOptions(
      screen.getByLabelText("Knockout rounds before the semifinals"),
      "3",
    );

    const draw = screen.getByRole("region", { name: "Your draw" });
    // Quarterfinal heading shows best of 3; semifinal and final stay single.
    expect(within(draw).getByText("Quarterfinal").textContent).toContain("best of 3");
    expect(within(draw).getByText("Semifinal").textContent).toContain("1 game");
  });

  it("puts the format and match rules in the share link", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<BracketGenerator initial={DEFAULT_STATE} />);

    await user.click(screen.getByRole("radio", { name: /Group stage, then knockout/ }));
    await user.selectOptions(screen.getByLabelText("Go through from each group"), "1");
    await user.selectOptions(screen.getByLabelText("Group matches"), "3");
    await user.selectOptions(screen.getByLabelText("Final"), "3");
    await user.click(screen.getByRole("button", { name: /Copy share link/ }));

    const url = new URL(writeText.mock.calls[0][0]);
    expect(url.searchParams.get("f")).toBe("groups");
    expect(url.searchParams.get("a")).toBe("1");
    expect(url.searchParams.get("gb")).toBe("3");
    expect(url.searchParams.get("sb")).toBe("3");
  });

  it("hides a copied link as soon as the draw changes", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<BracketGenerator initial={DEFAULT_STATE} />);

    await user.click(screen.getByRole("button", { name: /Copy share link/ }));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(screen.getByLabelText("Share link")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Tournament name/), "Club night");

    expect(screen.queryByText("Link copied")).toBeNull();
    expect(screen.queryByLabelText("Share link")).toBeNull();
  });

  it("falls back to Auto when the chosen group count no longer fits", async () => {
    const user = userEvent.setup();
    const twenty = Array.from({ length: 20 }, (_, i) => `P${i + 1}`).join("\n");
    render(
      <BracketGenerator
        initial={{ ...DEFAULT_STATE, text: twenty, format: "groups", groupCount: 5 }}
      />,
    );
    expect(screen.getByLabelText("Number of groups")).toHaveValue("5");

    const entries = screen.getByLabelText(/Players or pairs/);
    await user.clear(entries);
    await user.type(
      entries,
      Array.from({ length: 12 }, (_, i) => `P${i + 1}`).join("{enter}"),
    );

    expect(screen.getByLabelText("Number of groups")).toHaveValue("auto");
    expect(screen.getByRole("region", { name: "Your draw" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains when only one player in a pair has a level", () => {
    render(
      <BracketGenerator
        initial={{ ...DEFAULT_STATE, text: "Ana / Ben #4\nCy #3 / Di #2" }}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      /Give every player a level, or none/,
    );
    expect(screen.queryByRole("region", { name: "Your draw" })).toBeNull();
  });

  it("seeds pairs by the average of their players' levels", async () => {
    const user = userEvent.setup();
    render(
      <BracketGenerator
        initial={{
          ...DEFAULT_STATE,
          text: "Star #5 / Novice #1\nSteady #3 / Steady2 #3\nLow #1 / Low2 #2\nMid #2 / Mid2 #3",
        }}
      />,
    );

    await user.click(screen.getByRole("radio", { name: /By skill/ }));

    const draw = screen.getByRole("region", { name: "Your draw" });
    expect(within(draw).getByText(/a pair by the average of its players/)).toBeInTheDocument();
    // Averages 3, 3, 1.5 and 2.5: "Low / Low2" is seed 4 and meets seed 1.
    const lowMatch = within(draw).getByText("Low / Low2").closest("li")!;
    expect(lowMatch).toHaveTextContent(/Star \/ Novice|Steady \/ Steady2/);
    expect(lowMatch).not.toHaveTextContent("Mid / Mid2");
  });
});
