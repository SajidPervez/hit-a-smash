import { NextResponse } from "next/server";
import { z } from "zod";
import { signUp, DuplicateEmailError } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
});

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const limit = await consumeAuthAttempt({
    routeKey: "auth:signup",
    ip: getRequestIp(request),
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
