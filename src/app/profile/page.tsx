import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import EditSkillLevelForm from "../clubs/[clubId]/EditSkillLevelForm";
import EditProfileForm from "./EditProfileForm";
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
                  {club.status === "ACTIVE" && (
                    <Collapsible>
                      <CollapsibleTrigger className="w-fit font-mono text-xs text-muted-foreground hover:text-foreground">
                        Update skill level
                      </CollapsibleTrigger>
                      <CollapsibleContent className="pt-2">
                        <EditSkillLevelForm
                          membershipId={club.membershipId}
                          currentSkillLevel={club.skillLevel ?? 3}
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
    </main>
  );
}
