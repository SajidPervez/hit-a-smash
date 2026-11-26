import { describe, expect, it } from "vitest";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { connectAgent, mcpRequest } from "@/test/mcpHelpers";
import { listConnectedAgents } from "@/server/mcp/connections";
import { POST as mcp } from "@/app/mcp/route";
import { DELETE } from "./route";

const disconnect = (clientId: string, token?: string) =>
  DELETE(jsonRequest("http://localhost/x", { method: "DELETE", token }), {
    params: Promise.resolve({ clientId }),
  });

describe("DELETE /api/user/connected-agents/:clientId", () => {
  it("requires a signed-in session", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    expect((await disconnect(tokens.clientId)).status).toBe(401);
    expect(await listConnectedAgents(user.id)).toHaveLength(1);
  });

  it("disconnects the agent, which then loses access at once", async () => {
    const { user, token } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    const before = await mcp(mcpRequest("tools/list", {}, { token: tokens.access_token }));
    expect(before.status).toBe(200);

    expect((await disconnect(tokens.clientId, token)).status).toBe(200);

    const after = await mcp(mcpRequest("tools/list", {}, { token: tokens.access_token }));
    expect(after.status).toBe(401);
    expect(await listConnectedAgents(user.id)).toEqual([]);
  });

  it("answers 404 for an agent that isn't connected to this account", async () => {
    const { token } = await signUpAndLogin();
    const stranger = await signUpAndLogin();
    const theirs = await connectAgent(stranger.user.id);

    expect((await disconnect(theirs.clientId, token)).status).toBe(404);
    expect((await disconnect("mcp_nope", token)).status).toBe(404);
    // Someone else's connection survives.
    expect(await listConnectedAgents(stranger.user.id)).toHaveLength(1);
  });

  it("is closed to agents: a bearer token can't manage connections", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    const response = await DELETE(
      new Request("http://localhost/x", {
        method: "DELETE",
        headers: { authorization: `Bearer ${tokens.access_token}` },
      }),
      { params: Promise.resolve({ clientId: tokens.clientId }) },
    );
    expect(response.status).toBe(401);
    expect(await listConnectedAgents(user.id)).toHaveLength(1);
  });
});
