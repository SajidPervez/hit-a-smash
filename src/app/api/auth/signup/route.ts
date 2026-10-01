import { NextResponse } from "next/server";
import { z } from "zod";
import { signUp, DuplicateEmailError } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import { checkBotGuard } from "@/server/auth/botGuard";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import {
  notifyInBackground,
  sendSignupNotification,
} from "@/server/email/emailService";

// Password strength floor: at least 8 characters with both letters and
// numbers. Symbols/spaces stay allowed — the requirement is a minimum mix,
// not a restricted charset.
const passwordSchema = z
  .string()
  .min(8)
  .regex(/[a-zA-Z]/, "Password must include at least one letter")
  .regex(/[0-9]/, "Password must include at least one number");

const signupSchema = z.object({
  email: z.string().email(),
  password: passwordSchema,
  name: z.string().min(1),
  // Hidden-captcha fields; validated by checkBotGuard, not the schema.
  website: z.string().optional(),
  formIssuedAt: z.number().optional(),
});

export async function POST(request: Request) {
  const parsed = signupSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // Hidden captcha first: a rejected bot shouldn't even reach the rate
  // limiter's counters or the bcrypt hashing on the way to a duplicate check.
  const guard = checkBotGuard(parsed.data);
  if (!guard.ok) {
    // Deliberately vague: revealing which hidden check tripped would help
    // bot authors iterate. A human who hit a false positive can just retry.
    return NextResponse.json(
      { error: "Could not sign up. Please try again." },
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
