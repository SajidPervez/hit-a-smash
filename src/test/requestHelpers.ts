import { signUp } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE } from "@/server/auth/cookies";

export function jsonRequest(
  url: string,
  opts: { method?: string; body?: unknown; token?: string } = {},
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.token) headers["cookie"] = `${SESSION_COOKIE}=${opts.token}`;

  return new Request(url, {
    method: opts.method ?? "POST",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
}

export async function signUpAndLogin(
  overrides: Partial<{ email: string; password: string; name: string }> = {},
) {
  const user = await signUp({
    email: overrides.email ?? `user-${Math.random()}@example.com`,
    password: overrides.password ?? "password123",
    name: overrides.name ?? "Test User",
  });
  const { token } = await createSession(user.id);
  return { user, token };
}
