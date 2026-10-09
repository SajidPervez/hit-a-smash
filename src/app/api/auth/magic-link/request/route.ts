import { NextResponse } from "next/server";
import { z } from "zod";
import { checkBotGuard } from "@/server/auth/botGuard";
import { verifyTurnstileToken } from "@/server/auth/turnstile";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import {
  buildMagicLinkUrl,
  createMagicLinkToken,
  isMagicLinkEnabled,
  MAGIC_LINK_TTL_MINUTES,
} from "@/server/auth/magicLinkService";
import { requestOrigin } from "@/server/auth/oauthService";
import { sendMagicLinkEmail } from "@/server/email/emailService";
import { getSafeNextPath } from "@/lib/safeNavigation";

const requestSchema = z.object({
  email: z.string().email(),
  // Hidden-captcha fields; validated by checkBotGuard, not the schema.
  website: z.string().nullish(),
  formIssuedAt: z.number().nullish(),
  next: z.string().nullish(),
  // Cloudflare Turnstile token; verified server-side whenever the secret key
  // is configured, replacing the bot-guard fallback.
  turnstileToken: z.string().nullish(),
});

/**
 * Requests a magic-link sign-in email. Bot-protected (Turnstile in Managed
 * mode, or the hidden captcha in development) and rate limited like the
 * password routes — this endpoint triggers outgoing email, which is exactly
 * what a bot would abuse it for.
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
        { error: "Could not send the sign-in link. Please try again." },
        { status: 400 },
      );
    }
  }

  const limit = await consumeAuthAttempt({
    routeKey: "auth:magic-link",
    ip,
    email: parsed.data.email,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many authentication attempts" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  if (!isMagicLinkEnabled()) {
    return NextResponse.json(
      { error: "Email sign-in isn't configured on this server yet" },
      { status: 503 },
    );
  }

  const { token } = await createMagicLinkToken(parsed.data.email);
  const next = getSafeNextPath(parsed.data.next ?? null);
  const url = buildMagicLinkUrl(requestOrigin(request), token, next);

  const sent = await sendMagicLinkEmail({
    to: parsed.data.email,
    url,
    expiresInMinutes: MAGIC_LINK_TTL_MINUTES,
  });
  if (!sent) {
    if (process.env.NODE_ENV !== "production") {
      // Dev fallback so the flow works (and is testable) without Resend
      // credentials: surface the link in the response and the server log.
      console.log(`[magic-link] dev sign-in link for ${parsed.data.email}: ${url}`);
      return NextResponse.json({
        sent: false,
        devLink: url,
        message:
          "Email delivery isn't configured — showing the sign-in link for local development.",
      });
    }
    return NextResponse.json(
      { error: "Could not send the email. Please try again." },
      { status: 502 },
    );
  }

  return NextResponse.json({ sent: true });
}
