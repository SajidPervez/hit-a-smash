import {
  FORM_ISSUED_AT_FIELD,
  HONEYPOT_FIELD,
  MIN_FORM_FILL_MS,
} from "@/lib/botGuardFields";

/**
 * Hidden captcha for the public auth forms (signup, magic-link request).
 *
 * Two invisible checks, no external service and nothing for a human to solve:
 *
 * 1. Honeypot — a text input hidden from people (CSS-hidden, out of the tab
 *    order, aria-hidden) that form-spam bots fill along with the real fields.
 *    Humans never see it, so any value in it means "bot".
 * 2. Timing — the form carries a timestamp minted by the server when the page
 *    rendered. Submitting faster than a person could type the form rejects
 *    scripted posts that don't come from a real page render.
 *
 * Both checks are best-effort layers on top of the auth attempt rate limiter;
 * a determined bot that renders pages and reads the DOM gets through them.
 * They exist to make drive-by spam scripts uneconomical, not to stop
 * adversaries specifically targeting this app.
 */

export type BotGuardInput = {
  [HONEYPOT_FIELD]?: unknown;
  [FORM_ISSUED_AT_FIELD]?: unknown;
};

export type BotGuardResult =
  | { ok: true }
  | { ok: false; reason: "honeypot" | "timing" };

export function checkBotGuard(input: BotGuardInput): BotGuardResult {
  const website = input[HONEYPOT_FIELD];
  if (typeof website === "string" && website.trim() !== "") {
    return { ok: false, reason: "honeypot" };
  }

  const issuedAtRaw = input[FORM_ISSUED_AT_FIELD];
  const issuedAt =
    typeof issuedAtRaw === "number" ? issuedAtRaw : Number(issuedAtRaw);
  // A missing/garbled timestamp means the submission wasn't produced by the
  // rendered form (bots posting raw JSON skip it, for example).
  if (!Number.isFinite(issuedAt)) {
    return { ok: false, reason: "timing" };
  }

  const elapsedMs = Date.now() - issuedAt;
  // Also catches a timestamp in the future (negative elapsed), however that
  // happened — a real page render can never satisfy a negative elapsed time.
  if (elapsedMs < MIN_FORM_FILL_MS) {
    return { ok: false, reason: "timing" };
  }

  return { ok: true };
}
