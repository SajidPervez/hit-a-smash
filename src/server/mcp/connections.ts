import { prisma } from "@/lib/prisma";
import { normalizeScopes, parseStoredScope, type McpScope } from "./scopes";

/**
 * The agents (Claude, ChatGPT...) a person has connected, for the Profile
 * page. A "connection" is every live grant one client holds for this user:
 * a client can connect more than once (say, from two devices), and a refresh
 * replaces a row rather than adding one, so grouping by client gives one line
 * per agent.
 */

export type ConnectedAgent = {
  clientId: string;
  clientName: string;
  /** Widest scope any of its live grants carries. */
  scopes: McpScope[];
  /** When it last got a fresh token, i.e. last refreshed in use. */
  lastActiveAt: Date;
};

export async function listConnectedAgents(
  userId: string,
): Promise<ConnectedAgent[]> {
  const rows = await prisma.oAuthToken.findMany({
    where: {
      userId,
      revokedAt: null,
      refreshExpiresAt: { gt: new Date() },
    },
    include: { client: true },
    orderBy: { createdAt: "desc" },
  });

  const byClient = new Map<string, ConnectedAgent>();
  for (const row of rows) {
    const scopes = parseStoredScope(row.scope);
    const existing = byClient.get(row.client.clientId);
    if (!existing) {
      byClient.set(row.client.clientId, {
        clientId: row.client.clientId,
        clientName: row.client.clientName,
        scopes,
        // Rows are newest first, so the first one seen is the latest.
        lastActiveAt: row.createdAt,
      });
    } else {
      existing.scopes = normalizeScopes([...existing.scopes, ...scopes]);
    }
  }
  return [...byClient.values()];
}

/**
 * Cuts one agent off for this user: every live token dies at once (the next
 * call it makes gets a 401 and it can't refresh), and any approval it hasn't
 * yet exchanged for a token is voided so it can't come back through the door.
 * Returns whether the person had such a connection.
 */
export async function revokeAgentConnection(input: {
  userId: string;
  clientId: string;
}): Promise<boolean> {
  const client = await prisma.oAuthClient.findUnique({
    where: { clientId: input.clientId },
  });
  if (!client) return false;

  const now = new Date();
  const [tokens] = await Promise.all([
    prisma.oAuthToken.updateMany({
      where: { userId: input.userId, clientId: client.id, revokedAt: null },
      data: { revokedAt: now },
    }),
    prisma.oAuthAuthorizationCode.updateMany({
      where: { userId: input.userId, clientId: client.id, usedAt: null },
      data: { usedAt: now },
    }),
  ]);
  return tokens.count > 0;
}
