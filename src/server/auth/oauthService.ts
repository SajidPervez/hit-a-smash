import { prisma } from "@/lib/prisma";
import type { PublicUser } from "@/server/auth/authService";
import {
  notifyInBackground,
  sendSignupNotification,
} from "@/server/email/emailService";

/**
 * Social sign-in (Google / Facebook OAuth 2.0).
 *
 * Credentials come from env (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET,
 * FACEBOOK_CLIENT_ID / FACEBOOK_CLIENT_SECRET). Providers that aren't
 * configured keep their sign-in buttons disabled and their routes redirect
 * back to the login form with a friendly error.
 *
 * The redirect URI is derived from the origin the browser is actually on
 * (see requestOrigin), so the OAuth round-trip always stays on one host —
 * the CSRF state cookie is host-scoped, so a redirect to any other host
 * would lose the cookie. Every host the app is served from therefore needs
 * its own callback URI registered in the provider's console (e.g. both
 * https://www.hitasmash.com and https://play-rally-club.vercel.app).
 */

export type OAuthProvider = "google" | "facebook";

export class OAuthNotConfiguredError extends Error {
  constructor(provider: OAuthProvider) {
    super(`Social sign-in with ${provider} isn't configured on this server`);
    this.name = "OAuthNotConfiguredError";
  }
}

export class OAuthProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OAuthProfileError";
  }
}

export type OAuthProfile = {
  /** Verified email from the provider — the account identity. */
  email: string;
  name: string;
};

type ProviderConfig = {
  clientId: string | undefined;
  clientSecret: string | undefined;
  authorizeUrl: string;
  tokenUrl: string;
  scope: string;
};

const PROVIDERS: Record<OAuthProvider, ProviderConfig> = {
  google: {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
  },
  facebook: {
    clientId: process.env.FACEBOOK_CLIENT_ID,
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
    authorizeUrl: "https://www.facebook.com/v19.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v19.0/oauth/access_token",
    scope: "email,public_profile",
  },
};

export function isOAuthProvider(value: string): value is OAuthProvider {
  return value === "google" || value === "facebook";
}

export function isProviderConfigured(provider: OAuthProvider): boolean {
  const config = PROVIDERS[provider];
  return Boolean(config.clientId && config.clientSecret);
}

function requireConfig(provider: OAuthProvider) {
  const config = PROVIDERS[provider];
  if (!config.clientId || !config.clientSecret) {
    throw new OAuthNotConfiguredError(provider);
  }
  return {
    ...config,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
  };
}

/**
 * Public origin the browser is on. Behind the Vercel edge the real host and
 * scheme arrive in forwarded headers (request.url can reflect the internal
 * deployment host); fall back to the request URL when they're absent, e.g.
 * in local dev and unit tests.
 */
export function requestOrigin(request: Request): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const forwardedProto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ??
      "https";
    return `${forwardedProto}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

function callbackUri(provider: OAuthProvider, origin: string): string {
  return `${origin.replace(/\/$/, "")}/api/auth/oauth/${provider}/callback`;
}

/** Consent-screen URL the start route redirects the browser to. */
export function buildAuthorizeUrl(
  provider: OAuthProvider,
  state: string,
  origin: string,
): string {
  const config = requireConfig(provider);
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: callbackUri(provider, origin),
    response_type: "code",
    scope: config.scope,
    state,
  });
  return `${config.authorizeUrl}?${params.toString()}`;
}

type TokenResponse = { access_token?: string };

type GoogleProfile = {
  email?: string;
  email_verified?: boolean;
  name?: string;
};

type FacebookProfile = {
  email?: string;
  name?: string;
};

/** Exchanges the OAuth code for the provider profile (verified email + name). */
export async function exchangeCodeForProfile(
  provider: OAuthProvider,
  code: string,
  origin: string,
): Promise<OAuthProfile> {
  const config = requireConfig(provider);
  // Must byte-match the redirect_uri sent in the authorize step; the callback
  // request comes from the same host the flow started on, so deriving the
  // origin again there yields the same URI.
  const redirectUri = callbackUri(provider, origin);

  let accessToken: string | undefined;
  if (provider === "google") {
    const response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!response.ok) {
      throw new OAuthProfileError("Google rejected the sign-in attempt");
    }
    const token = (await response.json()) as TokenResponse;
    accessToken = token.access_token;
  } else {
    const params = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
    });
    const response = await fetch(`${config.tokenUrl}?${params.toString()}`);
    if (!response.ok) {
      throw new OAuthProfileError("Facebook rejected the sign-in attempt");
    }
    const token = (await response.json()) as TokenResponse;
    accessToken = token.access_token;
  }

  if (!accessToken) {
    throw new OAuthProfileError("No access token returned by the provider");
  }

  if (provider === "google") {
    const response = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      { headers: { authorization: `Bearer ${accessToken}` } },
    );
    if (!response.ok) {
      throw new OAuthProfileError("Could not read the Google profile");
    }
    const profile = (await response.json()) as GoogleProfile;
    if (!profile.email || profile.email_verified === false) {
      throw new OAuthProfileError(
        "Your Google account didn't share a verified email address",
      );
    }
    return {
      email: profile.email.toLowerCase(),
      name: profile.name?.trim() || profile.email,
    };
  }

  const response = await fetch(
    `https://graph.facebook.com/me?fields=id,name,email&access_token=${accessToken}`,
  );
  if (!response.ok) {
    throw new OAuthProfileError("Could not read the Facebook profile");
  }
  const profile = (await response.json()) as FacebookProfile;
  if (!profile.email) {
    throw new OAuthProfileError(
      "Your Facebook account didn't share an email address",
    );
  }
  return {
    email: profile.email.toLowerCase(),
    name: profile.name?.trim() || profile.email,
  };
}

/** Finds the account by verified email, or creates one with no password. */
export async function findOrCreateOAuthUser(
  profile: OAuthProfile,
): Promise<PublicUser> {
  const existing = await prisma.user.findUnique({
    where: { email: profile.email },
  });
  if (existing) {
    return {
      id: existing.id,
      email: existing.email,
      name: existing.name,
      activeClubId: existing.activeClubId,
    };
  }

  const user = await prisma.user.create({
    data: {
      email: profile.email,
      name: profile.name,
      // No passwordHash: this account signs in via the provider.
      passwordHash: null,
    },
  });

  // First-time social sign-in creates an account — notify the site owner
  // the same way a password signup does (best-effort, after the response).
  notifyInBackground(() =>
    sendSignupNotification({ name: user.name, email: user.email }),
  );

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    activeClubId: user.activeClubId,
  };
}
