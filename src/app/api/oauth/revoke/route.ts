import { revokeToken } from "@/server/mcp/oauth";
import { oauthJson, readParams } from "@/server/mcp/http";
import { corsPreflight } from "@/server/mcp/urls";

/** RFC 7009 token revocation. Always 200 so callers can't probe for tokens. */
export async function POST(request: Request) {
  const params = await readParams(request);
  await revokeToken({
    token: params.get("token"),
    clientId: params.get("client_id"),
  });
  return oauthJson({});
}

export function OPTIONS() {
  return corsPreflight();
}
