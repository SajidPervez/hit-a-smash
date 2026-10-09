import { NextResponse } from "next/server";
import { z } from "zod";
import {
  confirmPasswordReset,
  PasswordResetExpiredError,
  PasswordResetInvalidError,
} from "@/server/auth/passwordResetService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import { verifyTurnstileToken } from "@/server/auth/turnstile";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import { passwordSchema } from "@/lib/passwordSchema";

const confirmSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
  turnstileToken: z.string().nullish(),
});

/**
 * Applies a password reset: verifies the Turnstile token, consumes the
 * single-use reset token, updates the password, and starts a session so the
 * person lands straight in the app.
 */
export async function POST(request: Request) {
  const parsed = confirmSchema.safeParse(await request.json());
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
    routeKey: "auth:password-reset-confirm",
    ip,
    // Reset links aren't email-keyed (the hash is); the limiter's IP window
    // still throttles repeat attempts on the same host.
    email: "reset",
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let user;
  try {
    user = await confirmPasswordReset({
      token: parsed.data.token,
      password: parsed.data.password,
    });
  } catch (err) {
    if (err instanceof PasswordResetExpiredError) {
      return NextResponse.json(
        { error: err.message, expired: true },
        { status: 400 },
      );
    }
    if (err instanceof PasswordResetInvalidError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }

  if (user) {
    const { token, expiresAt } = await createSession(user.id);
    const response = NextResponse.json({ user }, { status: 200 });
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(expiresAt),
    );
    return response;
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
