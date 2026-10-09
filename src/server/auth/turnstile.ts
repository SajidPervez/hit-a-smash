/**
 * Cloudflare Turnstile (Managed mode) server-side verification.
 *
 * When TURNSTILE_SECRET_KEY is configured, every protected auth action must
 * carry a token the visitor's widget produced; the token is verified against
 * Cloudflare's siteverify endpoint before the action is processed — a
 * frontend-only check would be bypassable. When the key is absent (local
 * development), verification is skipped and the older hidden-captcha
 * bot-guard still covers the public forms.
 *
 * Turnstile works without the site sitting behind Cloudflare's CDN; the
 * secret + site key pair is all that's needed.
 */

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Hard cap so a hung Cloudflare call can never stall the auth request. */
const VERIFY_TIMEOUT_MS = 5000;

export function isTurnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY);
}

export type TurnstileResult = {
  configured: boolean;
  ok: boolean;
  errorCodes: string[];
};

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string,
): Promise<TurnstileResult> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    return { configured: false, ok: true, errorCodes: [] };
  }
  if (!token) {
    return { configured: true, ok: false, errorCodes: ["missing-input-response"] };
  }

  const body = new URLSearchParams({ secret, response: token });
  if (remoteIp && remoteIp !== "unknown") {
    body.set("remoteip", remoteIp);
  }

  try {
    const response = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body,
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (!response.ok) {
      return { configured: true, ok: false, errorCodes: ["siteverify-unavailable"] };
    }
    const data = (await response.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };
    return {
      configured: true,
      ok: data.success === true,
      errorCodes: data["error-codes"] ?? [],
    };
  } catch {
    // A verification outage must never wave a request through.
    return { configured: true, ok: false, errorCodes: ["siteverify-unreachable"] };
  }
}

/**
 * True when the failure is worth retrying as-is (expiry, transient outage)
 * versus a hard rejection. The auth routes answer with a retryable message
 * either way; the client resets the widget so a fresh token is generated.
 */
export function isTurnstileRetryable(result: TurnstileResult): boolean {
  return (
    result.ok ||
    result.errorCodes.every((code) =>
      [
        "timeout-or-duplicate",
        "expired-input-response",
        "siteverify-unavailable",
        "siteverify-unreachable",
      ].includes(code),
    )
  );
}
