import { APP_NAME } from "@/lib/brand";
import { SCOPES } from "./scopes";
import {
  authorizationServerUrls,
  mcpResourceUrl,
  originOf,
  withCors,
} from "./urls";

/** RFC 9728: tells an MCP client which authorization server guards /mcp. */
export function protectedResourceMetadata(request: Request): Response {
  const origin = originOf(request);
  return withCors(
    Response.json(
      {
        resource: mcpResourceUrl(origin),
        resource_name: `${APP_NAME} MCP`,
        authorization_servers: [origin],
        scopes_supported: SCOPES,
        bearer_methods_supported: ["header"],
      },
      // Built from the request's host headers, so never let a shared cache
      // keep one host's answer for another.
      { headers: { "cache-control": "no-store" } },
    ),
  );
}

/** RFC 8414: where to register, authorize, and exchange codes. */
export function authorizationServerMetadata(request: Request): Response {
  const origin = originOf(request);
  return withCors(
    Response.json(
      {
        ...authorizationServerUrls(origin),
        scopes_supported: SCOPES,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        revocation_endpoint_auth_methods_supported: ["none"],
      },
      { headers: { "cache-control": "no-store" } },
    ),
  );
}
