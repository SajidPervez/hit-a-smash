import type { PublicUser } from "./authService";
import { getUserFromToken } from "./sessionService";
import { SESSION_COOKIE, getCookie } from "./cookies";

export class UnauthorizedError extends Error {
  constructor() {
    super("Authentication required");
    this.name = "UnauthorizedError";
  }
}

export async function getCurrentUser(
  request: Request,
): Promise<PublicUser | null> {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  return getUserFromToken(token);
}

export async function requireUser(request: Request): Promise<PublicUser> {
  const user = await getCurrentUser(request);
  if (!user) throw new UnauthorizedError();
  return user;
}
