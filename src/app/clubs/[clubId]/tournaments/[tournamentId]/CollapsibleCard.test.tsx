import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import CollapsibleCard from "./CollapsibleCard";

describe("CollapsibleCard", () => {
  it("is closed unless asked to start open", () => {
    const { container, rerender } = render(
      <CollapsibleCard title="ENTRANTS" meta="8 entrants">
        <p>body</p>
      </CollapsibleCard>,
    );
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    rerender(
      <CollapsibleCard title="ENTRANTS" defaultOpen>
        <p>body</p>
      </CollapsibleCard>,
    );
    expect(container.querySelector("details")).toHaveAttribute("open");
  });

  it("shows the title and the status beside it, even while closed", () => {
    render(
      <CollapsibleCard title="GROUP · ROUND 2" meta="3/4 played">
        <p>body</p>
      </CollapsibleCard>,
    );
    expect(screen.getByText("GROUP · ROUND 2")).toBeInTheDocument();
    expect(screen.getByText("3/4 played")).toBeInTheDocument();
  });

  it("opens and closes from its header", async () => {
    const { container } = render(
      <CollapsibleCard title="MANAGE">
        <p>body</p>
      </CollapsibleCard>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByText("MANAGE"));
    expect(container.querySelector("details")).toHaveAttribute("open");
    await user.click(screen.getByText("MANAGE"));
    expect(container.querySelector("details")).not.toHaveAttribute("open");
  });

  it("can carry an anchor id", () => {
    const { container } = render(
      <CollapsibleCard title="MANAGE" id="manage">
        <p>body</p>
      </CollapsibleCard>,
    );
    expect(container.querySelector("#manage")).toBeInTheDocument();
  });
});
