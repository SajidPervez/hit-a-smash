import { NextResponse } from "next/server";
import { z } from "zod";
import {
  logIn,
  InvalidCredentialsError,
  SocialOnlyAccountError,
} from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import { verifyTurnstileToken } from "@/server/auth/turnstile";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  // Cloudflare Turnstile token; required server-side whenever the secret key
  // is configured. Frontend-only checks are bypassable, so the token is
  // verified against siteverify before anything else happens.
  turnstileToken: z.string().nullish(),
});

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json());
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
    routeKey: "auth:login",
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
    const user = await logIn(parsed.data);
    const { token, expiresAt } = await createSession(user.id);

    const response = NextResponse.json({ user }, { status: 200 });
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(expiresAt),
    );
    return response;
  } catch (err) {
    if (err instanceof InvalidCredentialsError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof SocialOnlyAccountError) {
      return NextResponse.json(
        { error: `${err.message}. Use one of the sign-in options below.` },
        { status: 401 },
      );
    }
    throw err;
  }
}
