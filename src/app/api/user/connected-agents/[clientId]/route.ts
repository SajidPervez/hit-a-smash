import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import { revokeAgentConnection } from "@/server/mcp/connections";

/**
 * Disconnects one of the signed-in user's agents. Browser session only: it is
 * deliberately not an MCP tool, so an agent can't manage connections.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clientId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clientId } = await params;

    const revoked = await revokeAgentConnection({ userId: user.id, clientId });
    if (!revoked) {
      return NextResponse.json(
        { error: "That agent isn't connected to your account" },
        { status: 404 },
      );
    }
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }
}
