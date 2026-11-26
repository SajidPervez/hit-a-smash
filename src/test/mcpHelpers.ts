import { createHash, randomBytes } from "node:crypto";
import {
  exchangeAuthorizationCode,
  issueAuthorizationCode,
  parseAuthorizationRequest,
  registerClient,
  type TokenResponse,
} from "@/server/mcp/oauth";
import type { McpScope } from "@/server/mcp/scopes";

export const ORIGIN = "http://localhost";
export const RESOURCE = `${ORIGIN}/mcp`;
export const REDIRECT_URI = "https://claude.ai/api/mcp/auth_callback";

export function pkcePair() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/** Registers a client and returns it, as an agent's first call would. */
export async function registerTestClient(redirectUris = [REDIRECT_URI]) {
  return registerClient({ clientName: "Test Agent", redirectUris });
}

/**
 * Runs the real authorization-code + PKCE flow for `userId` and returns the
 * resulting tokens — the same path an agent takes after the person approves.
 */
export async function connectAgent(
  userId: string,
  opts: { scopes?: McpScope[]; clientId?: string; resource?: string } = {},
): Promise<TokenResponse & { clientId: string }> {
  const { clientId, code, verifier } = await approveAgent(userId, opts);
  const tokens = await exchangeAuthorizationCode({
    code,
    clientId,
    redirectUri: REDIRECT_URI,
    codeVerifier: verifier,
    resource: null,
    expectedResource: RESOURCE,
  });
  return { ...tokens, clientId };
}

/**
 * The person approved, but the agent hasn't yet swapped the code for tokens.
 */
export async function approveAgent(
  userId: string,
  opts: { scopes?: McpScope[]; clientId?: string; resource?: string } = {},
): Promise<{ clientId: string; code: string; verifier: string }> {
  const clientId = opts.clientId ?? (await registerTestClient()).clientId;
  const { verifier, challenge } = pkcePair();

  const parsed = await parseAuthorizationRequest(
    (name) =>
      ({
        client_id: clientId,
        redirect_uri: REDIRECT_URI,
        response_type: "code",
        code_challenge: challenge,
        code_challenge_method: "S256",
        scope: (opts.scopes ?? ["read", "write"]).join(" "),
        state: "xyz",
        resource: opts.resource,
      })[name] ?? null,
    RESOURCE,
  );
  if (!parsed.ok) throw new Error("test authorization request rejected");

  const code = await issueAuthorizationCode({
    request: parsed.request,
    userId,
    grantedScopes: opts.scopes ?? ["read", "write"],
  });
  return { clientId, code, verifier };
}

/** One JSON-RPC call to the /mcp endpoint, as an MCP client would send it. */
export function mcpRequest(
  method: string,
  params: unknown,
  opts: { token?: string; id?: number } = {},
) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  return new Request(RESOURCE, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: opts.id ?? 1, method, params }),
  });
}
