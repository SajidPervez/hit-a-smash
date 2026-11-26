import {
  OAuthError,
  exchangeAuthorizationCode,
  refreshAccessToken,
} from "@/server/mcp/oauth";
import { oauthErrorResponse, oauthJson, readParams } from "@/server/mcp/http";
import { corsPreflight, mcpResourceUrl, originOf } from "@/server/mcp/urls";

/** Token endpoint: authorization_code (with PKCE) and refresh_token grants. */
export async function POST(request: Request) {
  const params = await readParams(request);
  try {
    const grantType = params.get("grant_type");
    if (grantType === "authorization_code") {
      const tokens = await exchangeAuthorizationCode({
        code: params.get("code"),
        clientId: params.get("client_id"),
        redirectUri: params.get("redirect_uri"),
        codeVerifier: params.get("code_verifier"),
        resource: params.get("resource"),
        expectedResource: mcpResourceUrl(originOf(request)),
      });
      return oauthJson(tokens);
    }
    if (grantType === "refresh_token") {
      const tokens = await refreshAccessToken({
        refreshToken: params.get("refresh_token"),
        clientId: params.get("client_id"),
        scope: params.get("scope"),
      });
      return oauthJson(tokens);
    }
    throw new OAuthError(
      "unsupported_grant_type",
      "grant_type must be authorization_code or refresh_token",
    );
  } catch (err) {
    if (err instanceof OAuthError) return oauthErrorResponse(err);
    throw err;
  }
}

export function OPTIONS() {
  return corsPreflight();
}
