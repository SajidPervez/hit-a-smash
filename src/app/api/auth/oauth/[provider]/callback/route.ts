import { NextResponse } from "next/server";
import { getSafeNextPath } from "@/lib/safeNavigation";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";
import {
  exchangeCodeForProfile,
  findOrCreateOAuthUser,
  isOAuthProvider,
  requestOrigin,
} from "@/server/auth/oauthService";

function loginUrlWithError(request: Request, error: string): NextResponse {
  const response = NextResponse.redirect(
    new URL(`/login?error=${error}`, request.url),
  );
  // Always drop the state cookie on the way out.
  response.cookies.delete("oauth_state_google");
  return response;
}

/** Finishes the social sign-in flow: verifies the CSRF state, exchanges the
 * code for a profile, finds or creates the account, and starts a session. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: rawProvider } = await params;
  if (!isOAuthProvider(rawProvider)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const provider = rawProvider;

  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");
  const stateCookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`oauth_state_${provider}=`))
    ?.split("=")
    .slice(1)
    .join("=");

  const clearStateCookies = (response: NextResponse) => {
    response.cookies.delete(`oauth_state_${provider}`);
    return response;
  };

  // The user cancelled at the provider's consent screen.
  if (requestUrl.searchParams.get("error")) {
    return clearStateCookies(
      NextResponse.redirect(new URL("/login?error=oauth_cancelled", request.url)),
    );
  }
  if (!code || !state || !stateCookie || stateCookie !== state) {
    return clearStateCookies(
      loginUrlWithError(request, "oauth_state"),
    );
  }

  let userId: string;
  try {
    // Derive the origin from this callback request: Google sent the browser
    // to the redirect_uri chosen at the start step, so this yields the exact
    // same URI the token exchange must present (Google enforces a byte match).
    const profile = await exchangeCodeForProfile(
      provider,
      code,
      requestOrigin(request),
    );
    const user = await findOrCreateOAuthUser(profile);
    userId = user.id;
  } catch (err) {
    // Surface the real cause in the server logs — the UI only gets a
    // generic message for anything that isn't an OAuthProfileError.
    // Values go in as arguments, not into the format string: `provider` comes
    // from the URL, and a "%s" in it would garble the log line.
    console.error("[oauth:%s] sign-in failed:", provider, err);
    const message =
      err instanceof Error && err.name === "OAuthProfileError"
        ? err.message
        : "Could not complete social sign-in";
    const errorKey = message.includes("isn't configured")
      ? "oauth_not_configured"
      : "oauth_failed";
    const response = NextResponse.redirect(
      new URL(`/login?error=${errorKey}&message=${encodeURIComponent(message)}`, request.url),
    );
    return clearStateCookies(response);
  }

  // Back to where the person was headed (e.g. the MCP consent screen), if the
  // start step recorded it. Re-sanitised here: the cookie is client-held.
  const nextCookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`oauth_next_${provider}=`))
    ?.split("=")
    .slice(1)
    .join("=");
  let destination = "/";
  if (nextCookie) {
    try {
      destination = getSafeNextPath(decodeURIComponent(nextCookie));
    } catch {
      destination = "/";
    }
  }

  const { token, expiresAt } = await createSession(userId);
  const response = NextResponse.redirect(new URL(destination, request.url));
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  response.cookies.delete(`oauth_state_${provider}`);
  response.cookies.delete(`oauth_next_${provider}`);
  return response;
}
