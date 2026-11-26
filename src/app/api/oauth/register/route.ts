import { OAuthError, registerClient } from "@/server/mcp/oauth";
import { oauthErrorResponse, oauthJson } from "@/server/mcp/http";
import { corsPreflight } from "@/server/mcp/urls";

/**
 * RFC 7591 dynamic client registration. MCP clients (Claude, ChatGPT, ...)
 * register themselves on first connect. Registration alone grants nothing: a
 * person still has to sign in and approve the client, and a client can only
 * ever be sent back to the redirect URIs it registered here.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return oauthJson(
      {
        error: "invalid_client_metadata",
        error_description: "Request body must be a JSON object",
      },
      400,
    );
  }

  try {
    const client = await registerClient({
      clientName: body.client_name,
      redirectUris: body.redirect_uris,
    });
    return oauthJson(
      {
        client_id: client.clientId,
        client_id_issued_at: Math.floor(client.createdAt.getTime() / 1000),
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      201,
    );
  } catch (err) {
    if (err instanceof OAuthError) return oauthErrorResponse(err);
    throw err;
  }
}

export function OPTIONS() {
  return corsPreflight();
}
