import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/requestAuth";
import {
  buildClientRedirect,
  issueAuthorizationCode,
  parseAuthorizationRequest,
} from "@/server/mcp/oauth";
import { readParams } from "@/server/mcp/http";
import { normalizeScopes } from "@/server/mcp/scopes";
import { mcpResourceUrl, originOf } from "@/server/mcp/urls";

/**
 * The consent screen's form posts here. Nothing in the form is trusted: the
 * whole authorization request is validated again against the registered client,
 * and the person must be signed in with the normal session cookie.
 */
export async function POST(request: Request) {
  const origin = originOf(request);

  // The session cookie is SameSite=Lax, so a cross-site form post wouldn't
  // carry it anyway; refuse it explicitly as well.
  const requestOriginHeader = request.headers.get("origin");
  if (
    request.headers.get("sec-fetch-site") === "cross-site" ||
    (requestOriginHeader && requestOriginHeader !== origin)
  ) {
    return NextResponse.json({ error: "Cross-site request" }, { status: 403 });
  }

  const params = await readParams(request);
  const user = await getCurrentUser(request);
  if (!user) {
    // Session expired while the consent screen was open: sign in again and
    // come back to the same authorization request.
    const back = new URLSearchParams();
    for (const [key, value] of params) {
      if (key !== "decision" && key !== "allow_write") back.set(key, value);
    }
    const next = `/oauth/authorize?${back.toString()}`;
    return NextResponse.redirect(
      new URL(`/login?next=${encodeURIComponent(next)}`, origin),
      303,
    );
  }

  const parsed = await parseAuthorizationRequest(
    (name) => params.get(name),
    mcpResourceUrl(origin),
  );
  if (!parsed.ok) {
    if (!parsed.redirectable) {
      return NextResponse.json({ error: parsed.message }, { status: 400 });
    }
    return NextResponse.redirect(
      buildClientRedirect(parsed.redirectUri, {
        error: parsed.error,
        error_description: parsed.description,
        state: parsed.state,
      }),
      303,
    );
  }
  const authRequest = parsed.request;

  if (params.get("decision") !== "approve") {
    return NextResponse.redirect(
      buildClientRedirect(authRequest.redirectUri, {
        error: "access_denied",
        error_description: "The user declined the request",
        state: authRequest.state,
      }),
      303,
    );
  }

  // The person may approve less than the app asked for, never more.
  const grantedScopes = normalizeScopes(
    authRequest.scopes.filter(
      (scope) => scope !== "write" || params.get("allow_write") === "on",
    ),
  );
  const code = await issueAuthorizationCode({
    request: authRequest,
    userId: user.id,
    grantedScopes,
  });
  return NextResponse.redirect(
    buildClientRedirect(authRequest.redirectUri, {
      code,
      state: authRequest.state,
    }),
    303,
  );
}
