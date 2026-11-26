import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listConnectedAgents } from "@/server/mcp/connections";
import { mcpResourceUrl, originFromHeaders } from "@/server/mcp/urls";
import CopyButton from "@/components/CopyButton";
import ConnectedAgents from "./ConnectedAgents";
import { listClubsForUser } from "@/server/membership/membershipService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import EditSkillLevelForm from "../clubs/[clubId]/EditSkillLevelForm";
import EditProfileForm from "./EditProfileForm";
import { skillLevelName } from "@/lib/skillLevels";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export default async function ProfilePage() {
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const clubs = await listClubsForUser(user.id);
  const activeClub =
    clubs.find((c) => c.id === user.activeClubId) ?? clubs[0] ?? null;

  const stats = activeClub
    ? (await getClubLeaderboard(activeClub.id)).find(
        (r) => r.membershipId === activeClub.membershipId,
      )
    : null;

  const agents = await listConnectedAgents(user.id);
  const mcpUrl = mcpResourceUrl(originFromHeaders(await headers()));
  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });

  const initials = user.name
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <Collapsible>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-primary/40 bg-primary/10 font-heading text-base font-bold text-primary">
                  {initials || "PL"}
                </div>
                <div>
                  <span className="eyebrow text-primary">PLAYER PROFILE</span>
                  <CardTitle as="h1" className="mt-0.5 text-2xl">
                    {user.name}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">{user.email}</p>
                </div>
              </div>
              <CollapsibleTrigger className="w-fit font-mono text-xs text-muted-foreground hover:text-foreground">
                Edit profile
              </CollapsibleTrigger>
            </div>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="pt-6">
              <EditProfileForm name={user.name} email={user.email} />
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      {activeClub && stats && (
        <Card>
          <CardHeader>
            <span className="eyebrow">{activeClub.name} · ALL-TIME</span>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3">
              <div className="stat-tile">
                <div className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
                  {stats.wins + stats.losses}
                </div>
                <div className="eyebrow mt-1">Matches</div>
              </div>
              <div className="stat-tile">
                <div className="font-heading text-2xl font-bold tracking-tight text-primary sm:text-3xl">
                  {stats.wins}–{stats.losses}
                </div>
                <div className="eyebrow mt-1">W–L</div>
              </div>
              <div className="stat-tile">
                <div className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
                  {stats.winPct === null ? "—" : `${stats.winPct}%`}
                </div>
                <div className="eyebrow mt-1">Win%</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <span className="eyebrow">CLUB MEMBERSHIPS ({clubs.length})</span>
        </CardHeader>
        <CardContent>
          {clubs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You haven&apos;t joined a club yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {clubs.map((club) => (
                <li key={club.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{club.name}</span>
                    <Badge
                      variant={club.role === "ADMIN" ? "default" : "secondary"}
                    >
                      {club.role} · {club.status}
                      {club.skillLevel ? ` · SKILL ${club.skillLevel}` : ""}
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Club skill:{" "}
                    <span className="font-medium text-foreground">
                      {club.skillLevel === null
                        ? "not set"
                        : `${club.skillLevel} — ${skillLevelName(club.skillLevel)}`}
                    </span>
                    {club.skillOverride != null && (
                      <span className="ml-2 rounded-md bg-gold/10 px-1.5 py-0.5 text-xs font-medium text-gold">
                        Admin override
                      </span>
                    )}
                  </p>
                  {club.status === "ACTIVE" && (
                    <Collapsible>
                      <CollapsibleTrigger className="w-fit font-mono text-xs text-muted-foreground hover:text-foreground">
                        Update your self-assessment
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-2">
                        <EditSkillLevelForm
                          membershipId={club.membershipId}
                          currentSkillLevel={club.selfSkillLevel ?? club.skillLevel ?? 3}
                          label="Your self-assessment"
                          helperText="Your own view of your play level. Club skill combines this with member ratings — changes never replace an admin override."
                        />
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <span className="eyebrow">CONNECTED AGENTS ({agents.length})</span>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            AI agents like Claude or ChatGPT that you&apos;ve connected act as
            you: they see and do only what your account can in your clubs.
            Disconnect one to cut its access straight away.
          </p>
          {agents.length > 0 && (
            <ConnectedAgents
              agents={agents.map((agent) => ({
                clientId: agent.clientId,
                clientName: agent.clientName,
                canWrite: agent.scopes.includes("write"),
                lastActive: dateFormat.format(agent.lastActiveAt),
              }))}
            />
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">
              {agents.length === 0
                ? "None connected. To connect one, add this as a connector:"
                : "Connector address:"}
            </span>
            <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">
              {mcpUrl}
            </code>
            <CopyButton value={mcpUrl} label="address" />
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
