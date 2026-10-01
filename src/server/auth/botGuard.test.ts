import { describe, expect, it } from "vitest";
import { MIN_FORM_FILL_MS } from "@/lib/botGuardFields";
import { checkBotGuard } from "./botGuard";

describe("checkBotGuard", () => {
  it("passes an empty honeypot with a plausible fill time", () => {
    expect(
      checkBotGuard({
        website: "",
        formIssuedAt: Date.now() - MIN_FORM_FILL_MS - 1000,
      }),
    ).toEqual({ ok: true });
  });

  it("fails the honeypot check when the hidden field was filled", () => {
    expect(
      checkBotGuard({
        website: "http://spam.example",
        formIssuedAt: Date.now() - 30_000,
      }),
    ).toEqual({ ok: false, reason: "honeypot" });
  });

  it("ignores whitespace-only honeypot values", () => {
    expect(
      checkBotGuard({
        website: "   ",
        formIssuedAt: Date.now() - 30_000,
      }),
    ).toEqual({ ok: true });
  });

  it("treats a missing honeypot field as empty (rendered forms include it)", () => {
    expect(
      checkBotGuard({ formIssuedAt: Date.now() - 30_000 }),
    ).toEqual({ ok: true });
  });

  it("fails the timing check for an instant submission", () => {
    expect(
      checkBotGuard({ website: "", formIssuedAt: Date.now() }),
    ).toEqual({ ok: false, reason: "timing" });
  });

  it("fails the timing check when the timestamp is missing or not a number", () => {
    expect(checkBotGuard({ website: "" })).toEqual({
      ok: false,
      reason: "timing",
    });
    expect(
      checkBotGuard({ website: "", formIssuedAt: "not-a-number" }),
    ).toEqual({ ok: false, reason: "timing" });
  });

  it("fails the timing check for a timestamp in the future", () => {
    expect(
      checkBotGuard({ website: "", formIssuedAt: Date.now() + 60_000 }),
    ).toEqual({ ok: false, reason: "timing" });
  });
});
