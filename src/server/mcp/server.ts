import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PublicUser } from "@/server/auth/authService";
import { APP_NAME } from "@/lib/brand";
import { hasScope, type McpScope } from "./scopes";
import { apiTools } from "./tools/apiTools";
import { readTools } from "./tools/readTools";
import type { ToolDef } from "./tools/types";

export const allTools: ToolDef[] = [...readTools, ...apiTools];

const INSTRUCTIONS = `${APP_NAME} runs skill-balanced badminton tournaments for clubs. \
You act as the signed-in person: you see and can change only what their account \
can — their clubs, with their role (member or club admin) in each. Admin-only \
actions fail with 403 for ordinary members.

Start with get_me for the user's clubs and ids. Then get_club (members, courts), \
list_tournaments and get_tournament (entrants, matches) give the ids the other \
tools take. Scores: record_match_result for single-elimination matches, \
record_game for group-stage and knockout matches (best of 3). A \
"membershipId" is a person's seat in one club, not their user id.`;

/**
 * One server per request (the transport is stateless). Which tools exist is
 * decided by the token's scopes: a read-only grant never even lists the write
 * tools. Everything a tool then does is checked against the user's own club
 * membership by the underlying route or service.
 */
export function createMcpServer(auth: {
  user: PublicUser;
  scopes: readonly McpScope[];
  origin: string;
}): McpServer {
  const server = new McpServer(
    { name: "hit-a-smash", version: "1.0.0" },
    { instructions: INSTRUCTIONS },
  );
  const context = { user: auth.user, origin: auth.origin };

  for (const tool of allTools) {
    if (!hasScope(auth.scopes, tool.access)) continue;

    const annotations = {
      title: tool.title,
      readOnlyHint: tool.access === "read",
      destructiveHint: tool.access === "write" && Boolean(tool.destructive),
      idempotentHint: tool.access === "read" || Boolean(tool.idempotent),
      openWorldHint: false,
    };

    if (Object.keys(tool.input).length === 0) {
      server.registerTool(
        tool.name,
        { title: tool.title, description: tool.description, annotations },
        async () => tool.run({}, context),
      );
    } else {
      server.registerTool(
        tool.name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema: tool.input,
          annotations,
        },
        async (args: Record<string, unknown>) => tool.run(args, context),
      );
    }
  }
  return server;
}
