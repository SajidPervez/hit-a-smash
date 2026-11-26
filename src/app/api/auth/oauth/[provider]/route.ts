import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getSafeNextPath } from "@/lib/safeNavigation";
import {
  buildAuthorizeUrl,
  isOAuthProvider,
  isProviderConfigured,
  requestOrigin,
} from "@/server/auth/oauthService";

/** Starts the social sign-in flow: sets the CSRF state cookie and redirects
 * to the provider's consent screen. */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: rawProvider } = await params;
  if (!isOAuthProvider(rawProvider)) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const provider = rawProvider;

  if (!isProviderConfigured(provider)) {
    return NextResponse.redirect(
      new URL("/login?error=oauth_not_configured", request.url),
    );
  }

  // Build the redirect_uri from the origin the browser is actually on so the
  // round-trip comes back to the same host. The state cookie below is
  // host-scoped, so a redirect to a different host (e.g. a fixed APP_URL
  // while browsing the custom domain) would lose the cookie and fail the
  // state check in the callback. Each origin must be registered in the
  // provider's console for this to be accepted.
  const origin = requestOrigin(request);

  const state = randomBytes(32).toString("hex");
  const response = NextResponse.redirect(
    new URL(buildAuthorizeUrl(provider, state, origin)),
  );
  // Remember where the person was headed (e.g. the MCP consent screen) so the
  // callback can send them back there instead of home. Only a same-site path
  // survives getSafeNextPath, so this can't become an open redirect.
  const requestedNext = new URL(request.url).searchParams.get("next");
  if (requestedNext) {
    response.cookies.set(`oauth_next_${provider}`, getSafeNextPath(requestedNext), {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      path: "/",
      maxAge: 600,
    });
  }
  response.cookies.set(`oauth_state_${provider}`, state, {
    httpOnly: true,
    sameSite: "lax",
    // An https origin (any real deployment) gets a Secure cookie; plain-http
    // local dev must not, or the browser would silently drop it.
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 600, // 10 minutes to complete the provider round-trip
  });
  return response;
}
