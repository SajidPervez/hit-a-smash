import type { PublicUser } from "@/server/auth/authService";
import { delegateRequest } from "@/server/auth/requestAuth";
import type { ToolResult } from "./tools/types";

/**
 * A Next route handler: (request, { params }) -> Response. The context type is
 * `never` so every route's own `{ params: Promise<{ id: string }> }` shape is
 * assignable; callRoute builds the params from the tool args itself.
 */
export type RouteHandler = (
  request: Request,
  context: never,
) => Promise<Response> | Response;

export type RouteSpec = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** e.g. "/api/matches/{matchId}/result" — `{name}` is filled from the args. */
  path: string;
  handler: RouteHandler;
  /** Args sent as query-string parameters instead of the JSON body. */
  query?: readonly string[];
};

const MAX_RESULT_CHARS = 100_000;

function text(value: string, isError = false): ToolResult {
  return {
    content: [{ type: "text", text: value }],
    ...(isError ? { isError: true } : {}),
  };
}

function describeError(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: unknown };
    if (typeof parsed.error === "string") return `${status}: ${parsed.error}`;
    if (parsed.error !== undefined) {
      return `${status}: ${JSON.stringify(parsed.error)}`;
    }
  } catch {
    // not JSON — fall through to the raw body
  }
  return `${status}: ${body || "Request failed"}`;
}

/**
 * Runs an existing route handler as `user`. The handler does all of its own
 * authorization against that user (club membership, admin role, ownership),
 * exactly as it does for a browser session — which is the point: the agent
 * can never do or see more than the person it acts for.
 */
export async function callRoute(
  user: PublicUser,
  spec: RouteSpec,
  args: Record<string, unknown>,
  origin: string,
): Promise<ToolResult> {
  const params: Record<string, string> = {};
  const used = new Set<string>();
  let path = spec.path;
  for (const match of spec.path.matchAll(/\{(\w+)\}/g)) {
    const key = match[1];
    const value = String(args[key] ?? "");
    params[key] = value;
    used.add(key);
    path = path.replace(`{${key}}`, encodeURIComponent(value));
  }

  // The real public origin, not a placeholder: some routes build links from
  // request.url (e.g. the start-date email), and those must point at this site.
  const url = new URL(path, origin);
  for (const key of spec.query ?? []) {
    used.add(key);
    const value = args[key];
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }

  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (!used.has(key) && value !== undefined) body[key] = value;
  }
  const sendBody =
    spec.method === "POST" ||
    spec.method === "PUT" ||
    spec.method === "PATCH" ||
    (spec.method === "DELETE" && Object.keys(body).length > 0);

  const request = delegateRequest(
    user,
    new Request(url, {
      method: spec.method,
      headers: { "content-type": "application/json" },
      body: sendBody ? JSON.stringify(body) : undefined,
    }),
  );

  let response: Response;
  try {
    response = await spec.handler(request, {
      params: Promise.resolve(params),
    } as never);
  } catch (err) {
    // Route handlers rethrow what they don't recognise; Next would answer 500.
    console.error("[mcp] %s %s failed", spec.method, spec.path, err);
    return text("500: Something went wrong handling that request", true);
  }

  const raw = await response.text();
  if (!response.ok) {
    return text(describeError(response.status, raw), true);
  }
  if (!raw) return text("Done.");
  return text(
    raw.length > MAX_RESULT_CHARS
      ? `${raw.slice(0, MAX_RESULT_CHARS)}\n…(truncated)`
      : raw,
  );
}
