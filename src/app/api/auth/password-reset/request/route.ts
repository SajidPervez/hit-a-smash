import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyTurnstileToken } from "@/server/auth/turnstile";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import {
  buildPasswordResetUrl,
  createPasswordResetToken,
  PASSWORD_RESET_TTL_MINUTES,
} from "@/server/auth/passwordResetService";
import { sendPasswordResetEmail } from "@/server/email/emailService";

const requestSchema = z.object({
  email: z.string().email(),
  turnstileToken: z.string().nullish(),
});

/**
 * Requests a password-reset email. Turnstile-protected (Managed mode) and
 * rate limited — this endpoint triggers outgoing email. The response is
 * always a generic success: unknown emails and social-only accounts are
 * silently skipped so account existence can't be probed.
 */
export async function POST(request: Request) {
  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const ip = getRequestIp(request);
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (!turnstile.ok) {
    return NextResponse.json(
      {
        error: "Verification failed. Please try again.",
        verificationFailed: true,
      },
      { status: 400 },
    );
  }

  const limit = await consumeAuthAttempt({
    routeKey: "auth:password-reset",
    ip,
    email: parsed.data.email,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const token = await createPasswordResetToken({ email: parsed.data.email });
  if (token) {
    const url = await buildPasswordResetUrl(requestOriginOf(request), token);
    const sent = await sendPasswordResetEmail({
      to: parsed.data.email,
      url,
      expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
    });
    if (!sent) {
      if (process.env.NODE_ENV !== "production") {
        // Dev fallback so the flow is testable without Resend credentials.
        console.log(`[password-reset] dev reset link for ${parsed.data.email}: ${url}`);
        return NextResponse.json({
          sent: true,
          devLink: url,
          message:
            "Email delivery isn't configured — showing the reset link for local development.",
        });
      }
      return NextResponse.json(
        { error: "Could not send the email. Please try again." },
        { status: 502 },
      );
    }
  }

  return NextResponse.json({ sent: true });
}

function requestOriginOf(request: Request): string {
  const url = new URL(request.url);
  return url.origin;
}
