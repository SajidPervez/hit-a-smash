import { OAuthError } from "./oauth";
import { withCors } from "./urls";

/** OAuth endpoints take application/x-www-form-urlencoded; JSON is tolerated. */
export async function readParams(request: Request): Promise<URLSearchParams> {
  const text = await request.text();
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>;
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(body ?? {})) {
        if (typeof value === "string") params.set(key, value);
      }
      return params;
    } catch {
      return new URLSearchParams();
    }
  }
  return new URLSearchParams(text);
}

const NO_STORE = { "cache-control": "no-store", pragma: "no-cache" };

export function oauthJson(body: unknown, status = 200): Response {
  return withCors(Response.json(body, { status, headers: NO_STORE }));
}

export function oauthErrorResponse(err: OAuthError): Response {
  return oauthJson(
    { error: err.code, error_description: err.message },
    err.status,
  );
}
