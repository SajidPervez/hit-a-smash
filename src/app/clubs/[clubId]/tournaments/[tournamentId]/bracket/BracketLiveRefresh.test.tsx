import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, afterEach, vi } from "vitest";
import BracketLiveRefresh from "./BracketLiveRefresh";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

afterEach(() => {
  vi.useRealTimers();
});
describe("BracketLiveRefresh", () => {
  beforeEach(() => {
    refresh.mockClear();
    vi.useFakeTimers();
  });

  it("refreshes visible bracket data on an interval", () => {
    render(<BracketLiveRefresh />);

    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(refresh).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
