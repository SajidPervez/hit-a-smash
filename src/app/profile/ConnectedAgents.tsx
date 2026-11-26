"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type ConnectedAgentRow = {
  clientId: string;
  clientName: string;
  canWrite: boolean;
  /** Already formatted on the server, e.g. "26 Nov 2026". */
  lastActive: string;
};

export default function ConnectedAgents({
  agents,
}: {
  agents: ConnectedAgentRow[];
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function disconnect(clientId: string) {
    setError(null);
    setBusy(clientId);
    const response = await fetch(
      `/api/user/connected-agents/${encodeURIComponent(clientId)}`,
      { method: "DELETE" },
    );
    setBusy(null);

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        typeof body?.error === "string" ? body.error : "Could not disconnect",
      );
      return;
    }
    setConfirming(null);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y divide-border">
        {agents.map((agent) => (
          <li
            key={agent.clientId}
            className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{agent.clientName}</span>
                <Badge variant={agent.canWrite ? "default" : "secondary"}>
                  {agent.canWrite ? "Can make changes" : "Read only"}
                </Badge>
              </div>
              <span className="text-xs text-muted-foreground">
                Last active {agent.lastActive}
              </span>
            </div>

            {confirming === agent.clientId ? (
              <span className="inline-flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  Disconnect {agent.clientName}?
                </span>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => disconnect(agent.clientId)}
                  disabled={busy === agent.clientId}
                  aria-busy={busy === agent.clientId}
                >
                  {busy === agent.clientId ? "Disconnecting…" : "Confirm"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setConfirming(null)}
                  disabled={busy === agent.clientId}
                >
                  Cancel
                </Button>
              </span>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={`Disconnect ${agent.clientName}`}
                onClick={() => {
                  setError(null);
                  setConfirming(agent.clientId);
                }}
              >
                Disconnect
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
