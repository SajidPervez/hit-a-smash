import { NextResponse } from "next/server";
import { z } from "zod";
import { signUp, DuplicateEmailError } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import { checkBotGuard } from "@/server/auth/botGuard";
import { verifyTurnstileToken } from "@/server/auth/turnstile";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import {
  notifyInBackground,
  sendSignupNotification,
} from "@/server/email/emailService";
import { passwordSchema } from "@/lib/passwordSchema";

const signupSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  name: z.string().min(1),
  // Hidden-captcha fields; validated by checkBotGuard, not the schema.
  website: z.string().optional(),
  formIssuedAt: z.number().optional(),
  // Cloudflare Turnstile token; verified against siteverify whenever the
  // secret key is configured, replacing the bot-guard fallback.
  turnstileToken: z.string().nullish(),
});

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // Bot protection first: a rejected bot shouldn't even reach the rate
  // limiter's counters or the bcrypt hashing on the way to a duplicate
  // check. Turnstile (verified server-side) when configured; the hidden
  // captcha otherwise.
  const ip = getRequestIp(request);
  const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
  if (turnstile.configured && !turnstile.ok) {
    return NextResponse.json(
      {
        error: "Verification failed. Please try again.",
        verificationFailed: true,
      },
      { status: 400 },
    );
  }
  if (!turnstile.configured) {
    const guard = checkBotGuard(parsed.data);
    if (!guard.ok) {
      // Deliberately vague: revealing which hidden check tripped would help
      // bot authors iterate. A human who hit a false positive can just retry.
      return NextResponse.json(
        { error: "Could not sign up. Please try again." },
        { status: 400 },
      );
    }
  }

  const limit = await consumeAuthAttempt({
    routeKey: "auth:signup",
    ip,
    email: parsed.data.email,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many authentication attempts" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  try {
    const user = await signUp(parsed.data);

    // Best-effort owner notification — scheduled after the response so the
    // signup is never delayed (or failed) by the email.
    notifyInBackground(() =>
      sendSignupNotification({ name: user.name, email: user.email }),
    );

    const { token, expiresAt } = await createSession(user.id);

    const response = NextResponse.json({ user }, { status: 201 });
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(expiresAt),
    );
    return response;
  } catch (err) {
    if (err instanceof DuplicateEmailError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
