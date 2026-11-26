import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { verifyAccessToken } from "@/server/mcp/oauth";
import { createMcpServer } from "@/server/mcp/server";
import {
  CORS_HEADERS,
  corsPreflight,
  mcpResourceUrl,
  originOf,
  protectedResourceMetadataUrl,
  withCors,
} from "@/server/mcp/urls";
import { formatScope } from "@/server/mcp/scopes";

/**
 * The MCP endpoint (Streamable HTTP, stateless, JSON responses).
 *
 * Authentication is OAuth: an agent that connects without a token gets a 401
 * pointing at our protected-resource metadata, from which it discovers the
 * authorization server (this same app), registers, sends the person through the
 * normal login + consent screen, and comes back with a bearer token. That token
 * resolves to one user, and every tool then acts as that user.
 */

function unauthorized(request: Request, invalidToken: boolean): Response {
  const origin = originOf(request);
  const parts = [
    `resource_metadata="${protectedResourceMetadataUrl(origin)}"`,
    `scope="${formatScope(["read", "write"])}"`,
  ];
  if (invalidToken) parts.unshift('error="invalid_token"');
  return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: {
      "content-type": "application/json",
      "www-authenticate": `Bearer ${parts.join(", ")}`,
      "cache-control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

export async function POST(request: Request) {
  const match = /^Bearer\s+(\S+)$/i.exec(
    request.headers.get("authorization") ?? "",
  );
  if (!match) return unauthorized(request, false);

  const origin = originOf(request);
  const auth = await verifyAccessToken(match[1], mcpResourceUrl(origin));
  if (!auth) return unauthorized(request, true);

  const server = createMcpServer({ ...auth, origin });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless: nothing to remember between calls
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return withCors(await transport.handleRequest(request));
  } finally {
    await transport.close();
    await server.close();
  }
}

// No server-initiated streams or sessions in stateless mode.
function methodNotAllowed(): Response {
  return withCors(
    new Response(
      JSON.stringify({
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed." },
        id: null,
      }),
      {
        status: 405,
        headers: { allow: "POST, OPTIONS", "content-type": "application/json" },
      },
    ),
  );
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;

export function OPTIONS() {
  return corsPreflight();
}
