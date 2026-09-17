import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import EditSkillLevelForm from "../clubs/[clubId]/EditSkillLevelForm";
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

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <CardHeader>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Hit-a-Smash
          </span>
          <CardTitle className="text-2xl">{user.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{user.email}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Club memberships ({clubs.length})
          </span>
        </CardHeader>
        <CardContent>
          {clubs.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You haven&apos;t joined a club yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {clubs.map((club) => (
                <li key={club.id} className="flex flex-col gap-2 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{club.name}</span>
                    <Badge variant={club.role === "ADMIN" ? "default" : "secondary"}>
                      {club.role} · {club.status}
                      {club.skillLevel ? ` · skill ${club.skillLevel}` : ""}
                    </Badge>
                  </div>
                  {club.status === "ACTIVE" && (
                    <Collapsible>
                      <CollapsibleTrigger className="text-left text-sm text-muted-foreground hover:text-foreground">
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

      {activeClub && stats && (
        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {activeClub.name} · All-time
            </span>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg border border-border p-4 text-center">
                <div className="text-2xl font-semibold">
                  {stats.wins + stats.losses}
                </div>
                <div className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">
                  Matches
                </div>
              </div>
              <div className="rounded-lg border border-border p-4 text-center">
                <div className="text-2xl font-semibold text-primary">
                  {stats.wins}–{stats.losses}
                </div>
                <div className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">
                  W–L
                </div>
              </div>
              <div className="rounded-lg border border-border p-4 text-center">
                <div className="text-2xl font-semibold">
                  {stats.winPct === null ? "—" : `${stats.winPct}%`}
                </div>
                <div className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">
                  Win%
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
