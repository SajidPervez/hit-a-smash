import { describe, expect, it } from "vitest";
import { gamesToWinFor, isBestOf3Match } from "./matchFormat";

describe("isBestOf3Match", () => {
  it("uses bestOf3 for the group stage, whatever the knockout setting", () => {
    expect(isBestOf3Match({ bestOf3: false, knockoutBestOf3: true }, "GROUP")).toBe(false);
    expect(isBestOf3Match({ bestOf3: true, knockoutBestOf3: false }, "GROUP")).toBe(true);
  });

  it("uses knockoutBestOf3 for the knockout stage when it is set", () => {
    expect(isBestOf3Match({ bestOf3: false, knockoutBestOf3: true }, "KNOCKOUT")).toBe(true);
    expect(isBestOf3Match({ bestOf3: true, knockoutBestOf3: false }, "KNOCKOUT")).toBe(false);
  });

  it("makes the knockout follow bestOf3 when knockoutBestOf3 is null", () => {
    expect(isBestOf3Match({ bestOf3: true, knockoutBestOf3: null }, "KNOCKOUT")).toBe(true);
    expect(isBestOf3Match({ bestOf3: false, knockoutBestOf3: null }, "KNOCKOUT")).toBe(false);
  });
});

describe("gamesToWinFor", () => {
  it("is 2 for a best-of-3 stage and 1 for a single game", () => {
    const t = { bestOf3: false, knockoutBestOf3: true };
    expect(gamesToWinFor(t, "GROUP")).toBe(1);
    expect(gamesToWinFor(t, "KNOCKOUT")).toBe(2);
  });
});
