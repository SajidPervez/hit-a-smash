import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUpAndLogin } from "@/test/requestHelpers";
import {
  REDIRECT_URI,
  RESOURCE,
  approveAgent,
  connectAgent,
  registerTestClient,
} from "@/test/mcpHelpers";
import { exchangeAuthorizationCode, refreshAccessToken, verifyAccessToken } from "./oauth";
import { listConnectedAgents, revokeAgentConnection } from "./connections";

describe("listConnectedAgents", () => {
  it("lists one line per agent with its widest scope", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    await connectAgent(user.id, { clientId: client.clientId, scopes: ["read"] });
    await connectAgent(user.id, { clientId: client.clientId }); // a second device, read+write
    const other = await registerTestClient();
    await connectAgent(user.id, { clientId: other.clientId, scopes: ["read"] });

    const agents = await listConnectedAgents(user.id);
    expect(agents).toHaveLength(2);
    const first = agents.find((a) => a.clientId === client.clientId)!;
    expect(first.clientName).toBe("Test Agent");
    expect(first.scopes).toEqual(["read", "write"]);
    expect(agents.find((a) => a.clientId === other.clientId)!.scopes).toEqual(["read"]);
  });

  it("keeps a refreshed agent as a single line", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    await refreshAccessToken({
      refreshToken: tokens.refresh_token,
      clientId: tokens.clientId,
      scope: null,
    });
    expect(await listConnectedAgents(user.id)).toHaveLength(1);
  });

  it("leaves out revoked and expired grants, and other people's", async () => {
    const { user } = await signUpAndLogin();
    const stranger = await signUpAndLogin();
    await connectAgent(stranger.user.id);
    expect(await listConnectedAgents(user.id)).toEqual([]);

    const tokens = await connectAgent(user.id);
    expect(await listConnectedAgents(user.id)).toHaveLength(1);

    await prisma.oAuthToken.updateMany({
      where: { userId: user.id },
      data: { refreshExpiresAt: new Date(Date.now() - 1000) },
    });
    expect(await listConnectedAgents(user.id)).toEqual([]);

    await prisma.oAuthToken.updateMany({
      where: { userId: user.id },
      data: { refreshExpiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() },
    });
    expect(await listConnectedAgents(user.id)).toEqual([]);
    expect(tokens.clientId).toBeTruthy();
  });
});

describe("revokeAgentConnection", () => {
  it("kills every live token and the refresh token of that agent", async () => {
    const { user } = await signUpAndLogin();
    const client = await registerTestClient();
    const a = await connectAgent(user.id, { clientId: client.clientId });
    const b = await connectAgent(user.id, { clientId: client.clientId });

    expect(
      await revokeAgentConnection({ userId: user.id, clientId: client.clientId }),
    ).toBe(true);

    for (const tokens of [a, b]) {
      expect(await verifyAccessToken(tokens.access_token, RESOURCE)).toBeNull();
      await expect(
        refreshAccessToken({
          refreshToken: tokens.refresh_token,
          clientId: client.clientId,
          scope: null,
        }),
      ).rejects.toMatchObject({ code: "invalid_grant" });
    }
    expect(await listConnectedAgents(user.id)).toEqual([]);
  });

  it("voids an approval the agent hasn't exchanged yet", async () => {
    const { user } = await signUpAndLogin();
    const { clientId, code, verifier } = await approveAgent(user.id);
    // Connected once already, so there is something to revoke.
    await connectAgent(user.id, { clientId });

    await revokeAgentConnection({ userId: user.id, clientId });
    await expect(
      exchangeAuthorizationCode({
        code,
        clientId,
        redirectUri: REDIRECT_URI,
        codeVerifier: verifier,
        resource: null,
        expectedResource: RESOURCE,
      }),
    ).rejects.toMatchObject({ code: "invalid_grant" });
  });

  it("touches only that person's grant of that agent", async () => {
    const { user } = await signUpAndLogin();
    const stranger = await signUpAndLogin();
    const client = await registerTestClient();
    const mine = await connectAgent(user.id, { clientId: client.clientId });
    const theirs = await connectAgent(stranger.user.id, { clientId: client.clientId });
    const otherAgent = await connectAgent(user.id);

    await revokeAgentConnection({ userId: user.id, clientId: client.clientId });

    expect(await verifyAccessToken(mine.access_token, RESOURCE)).toBeNull();
    expect(await verifyAccessToken(theirs.access_token, RESOURCE)).not.toBeNull();
    expect(await verifyAccessToken(otherAgent.access_token, RESOURCE)).not.toBeNull();
  });

  it("says no when there is nothing to disconnect", async () => {
    const { user } = await signUpAndLogin();
    const stranger = await signUpAndLogin();
    const client = await registerTestClient();
    await connectAgent(stranger.user.id, { clientId: client.clientId });

    expect(
      await revokeAgentConnection({ userId: user.id, clientId: client.clientId }),
    ).toBe(false);
    expect(
      await revokeAgentConnection({ userId: user.id, clientId: "mcp_nope" }),
    ).toBe(false);
    // The stranger's connection is untouched.
    expect(await listConnectedAgents(stranger.user.id)).toHaveLength(1);
  });
});
