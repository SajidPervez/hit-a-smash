import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { ensureActiveClub } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import PromoteButton from "./PromoteButton";
import RemoveMemberButton from "./RemoveMemberButton";
import LeaveClubButton from "./LeaveClubButton";
import EditSkillLevelForm from "./EditSkillLevelForm";
import RegenerateInviteCodeButton from "./RegenerateInviteCodeButton";
import DeleteClubButton from "./DeleteClubButton";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

export default async function ClubDashboardPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const club = await getClubDetail(clubId);
  if (!club) notFound();

  const myMembership = club.memberships.find(
    (m) => m.userId === user.id && m.status !== "REMOVED",
  );
  if (!myMembership) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>{club.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-destructive">
              You are not a member of this club.
            </p>
          </CardContent>
        </Card>
      </main>
    );
  }
  if (myMembership.status === "PENDING") {
    redirect(`/onboarding/${myMembership.id}`);
  }

  await ensureActiveClub(user.id, club.id);

  const tournaments = await listTournamentsForClub(club.id);

  const visibleMembers = club.memberships.filter((m) => m.status !== "REMOVED");
  const activeTournamentCount = tournaments.filter(
    (t) => t.status === "ACTIVE",
  ).length;

  const stats = [
    { label: "Members", value: visibleMembers.length },
    {
      label: `Active tournament${activeTournamentCount === 1 ? "" : "s"}`,
      value: activeTournamentCount,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{club.name}</CardTitle>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Members ({visibleMembers.length})
            </span>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {visibleMembers.map((m) => {
                const canEditSkill =
                  m.status === "ACTIVE" &&
                  (m.userId === user.id || myMembership.role === "ADMIN");
                return (
                  <li key={m.id} className="flex flex-col gap-2 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-foreground">{m.name}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant={m.role === "ADMIN" ? "default" : "secondary"}>
                          {m.role} · {m.status}
                          {m.skillLevel ? ` · skill ${m.skillLevel}` : ""}
                        </Badge>
                        {myMembership.role === "ADMIN" &&
                          m.role !== "ADMIN" &&
                          m.status === "ACTIVE" && (
                            <PromoteButton clubId={club.id} membershipId={m.id} />
                          )}
                        {myMembership.role === "ADMIN" && m.role !== "ADMIN" && (
                          <RemoveMemberButton
                            clubId={club.id}
                            membershipId={m.id}
                          />
                        )}
                      </div>
                    </div>
                    {canEditSkill && (
                      <Collapsible>
                        <CollapsibleTrigger className="group/skill-trigger flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                          <ChevronDownIcon className="size-3.5 transition-transform group-aria-expanded/skill-trigger:rotate-180" />
                          Edit skill level
                        </CollapsibleTrigger>
                        <CollapsibleContent className="pt-2">
                          <EditSkillLevelForm
                            membershipId={m.id}
                            currentSkillLevel={m.skillLevel ?? 3}
                          />
                        </CollapsibleContent>
                      </Collapsible>
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent>
          {myMembership.role !== "ADMIN" && (
            <CardFooter>
              <LeaveClubButton clubId={club.id} />
            </CardFooter>
          )}
        </Card>

        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Club info
            </span>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {myMembership.role === "ADMIN" && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Invite code:</span>
                <code className="rounded-md bg-muted px-2 py-1 font-mono text-sm">
                  {club.inviteCode}
                </code>
                <RegenerateInviteCodeButton clubId={club.id} />
                <span className="text-[0.625rem] tracking-wide text-muted-foreground uppercase">
                  Admin only
                </span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {stats.map((s) => (
                <div
                  key={s.label}
                  className="rounded-lg border border-border bg-card p-4"
                >
                  <div className="text-2xl font-semibold">{s.value}</div>
                  <div className="text-xs text-muted-foreground">{s.label}</div>
                </div>
              ))}
            </div>

            <Link
              href={`/clubs/${club.id}/tournaments`}
              className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              Tournaments →
            </Link>

            {myMembership.role === "ADMIN" && (
              <div>
                <DeleteClubButton clubId={club.id} />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
