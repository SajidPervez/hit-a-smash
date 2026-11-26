import type { z } from "zod";
import type { PublicUser } from "@/server/auth/authService";
import type { McpScope } from "../scopes";

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

export type ToolContext = {
  user: PublicUser;
  /** Public origin the agent connected to; wrapped routes build links from it. */
  origin: string;
};

export type ToolDef = {
  name: string;
  title: string;
  description: string;
  /** Scope a token needs to see and call this tool. */
  access: McpScope;
  input: z.ZodRawShape;
  /** Hints for the client's approval UI (MCP tool annotations). */
  destructive?: boolean;
  idempotent?: boolean;
  run: (
    args: Record<string, unknown>,
    context: ToolContext,
  ) => Promise<ToolResult>;
};

export function jsonResult(value: unknown): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

export function errorResult(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}
