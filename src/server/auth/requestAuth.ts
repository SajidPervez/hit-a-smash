import type { PublicUser } from "./authService";
import { getUserFromToken } from "./sessionService";
import { SESSION_COOKIE, getCookie } from "./cookies";

export class UnauthorizedError extends Error {
  constructor() {
    super("Authentication required");
    this.name = "UnauthorizedError";
  }
}

/**
 * Requests the MCP server builds itself to call a route handler in-process on
 * behalf of an OAuth-authenticated agent. The identity is attached to the
 * Request *object* (never to a header or cookie), so nothing an outside caller
 * sends can claim it — the public /api routes still accept only the session
 * cookie, and an MCP bearer token is only ever honoured at /mcp.
 */
const delegatedUsers = new WeakMap<Request, PublicUser>();

export function delegateRequest(user: PublicUser, request: Request): Request {
  delegatedUsers.set(request, user);
  return request;
}

export async function getCurrentUser(
  request: Request,
): Promise<PublicUser | null> {
  const delegated = delegatedUsers.get(request);
  if (delegated) return delegated;

  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return getUserFromToken(token);
}

export async function requireUser(request: Request): Promise<PublicUser> {
  const user = await getCurrentUser(request);
  if (!user) throw new UnauthorizedError();
  return user;
}
