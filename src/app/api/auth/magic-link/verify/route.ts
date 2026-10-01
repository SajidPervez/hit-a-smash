import { NextResponse } from "next/server";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import {
  consumeMagicLinkToken,
  findOrCreateMagicUser,
  MagicLinkExpiredError,
  MagicLinkInvalidError,
} from "@/server/auth/magicLinkService";
import { getSafeNextPath } from "@/lib/safeNavigation";

function loginUrlWithError(request: Request, message: string): NextResponse {
  return NextResponse.redirect(
    new URL(
      `/login?error=magic_link&message=${encodeURIComponent(message)}`,
      request.url,
    ),
  );
}

/**
 * Finishes the magic-link flow: consumes the single-use token, finds or
 * creates the account, and starts a session. GET is fine here because the
 * token arrives from a one-time email link (the thing being proven), the
 * same contract the OAuth callback uses.
 */
export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const token = requestUrl.searchParams.get("token");
  if (!token) {
    return loginUrlWithError(
      request,
      "That sign-in link is invalid or has already been used.",
    );
  }

  try {
    const email = await consumeMagicLinkToken(token);
    const user = await findOrCreateMagicUser(email);
    const { token: sessionToken, expiresAt } = await createSession(user.id);

    const next = getSafeNextPath(requestUrl.searchParams.get("next"));
    const response = NextResponse.redirect(new URL(next, request.url));
    response.cookies.set(
      SESSION_COOKIE,
      sessionToken,
      sessionCookieOptions(expiresAt),
    );
    return response;
  } catch (err) {
    if (err instanceof MagicLinkExpiredError) {
      return loginUrlWithError(
        request,
        "That sign-in link has expired. Request a new one.",
      );
    }
    if (err instanceof MagicLinkInvalidError) {
      return loginUrlWithError(
        request,
        "That sign-in link is invalid or has already been used.",
      );
    }
    throw err;
  }
}
