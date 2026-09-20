import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import {
  buildAuthorizeUrl,
  isOAuthProvider,
  isProviderConfigured,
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

  const state = randomBytes(32).toString("hex");
  const response = NextResponse.redirect(
    new URL(buildAuthorizeUrl(provider, state)),
  );
  response.cookies.set(`oauth_state_${provider}`, state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600, // 10 minutes to complete the provider round-trip
  });
  return response;
}
