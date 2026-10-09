import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import CopyButton from "./CopyButton";

const writeText = vi.fn();

beforeEach(() => {
  writeText.mockClear();
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(Object.getPrototypeOf(navigator)), {
      clipboard: { writeText },
    }),
  );
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("CopyButton", () => {
  it("copies the value and shows a copied confirmation", async () => {
    writeText.mockResolvedValue(undefined);
    render(<CopyButton value="5M752D" label="Code" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy Code" }));
    // setCopied(true) lands on a microtask after the write resolves.
    await act(async () => {});

    expect(writeText).toHaveBeenCalledWith("5M752D");
    expect(screen.getByRole("button", { name: "Copy Code" })).toHaveTextContent(
      "Copied",
    );
  });

  it("reverts to the copy label after two seconds", async () => {
    writeText.mockResolvedValue(undefined);
    render(<CopyButton value="5M752D" label="Code" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy Code" }));
    await act(async () => {});
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    await act(async () => {});

    expect(screen.getByRole("button", { name: "Copy Code" })).toHaveTextContent(
      "Code",
    );
  });

  it("stays usable when the clipboard write is rejected", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(<CopyButton value="5M752D" label="Code" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy Code" }));
    // The rejected write settles asynchronously.
    await act(async () => {});

    expect(screen.getByRole("button", { name: "Copy Code" })).toHaveTextContent(
      "Code",
    );
    expect(writeText).toHaveBeenCalledWith("5M752D");
  });

  it("supports the Copy invite code label and accessible name", async () => {
    writeText.mockResolvedValue(undefined);
    render(<CopyButton value="QVYPHK" label="Copy invite code" ariaLabel="Copy invite code" />);

    fireEvent.click(screen.getByRole("button", { name: "Copy invite code" }));
    await act(async () => {});

    expect(writeText).toHaveBeenCalledWith("QVYPHK");
    expect(
      screen.getByRole("button", { name: "Copy invite code" }),
    ).toHaveTextContent("Copied");
  });
});
