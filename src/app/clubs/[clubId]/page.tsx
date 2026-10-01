import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronDownIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import PromoteButton from "./PromoteButton";
import RemoveMemberButton from "./RemoveMemberButton";
import LeaveClubButton from "./LeaveClubButton";
import EditSkillLevelForm from "./EditSkillLevelForm";
import RegenerateInviteCodeButton from "./RegenerateInviteCodeButton";
import CopyButton from "@/components/CopyButton";
import DeleteClubButton from "./DeleteClubButton";
import SetupChecklist from "./SetupChecklist";
import WelcomeTour from "./WelcomeTour";
import { hasCompletedOnboardingTour } from "@/server/onboarding/onboardingService";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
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

  // Note: no ensureActiveClub here — visiting a club must never silently
  // rewrite the user's default club (see tournaments/page.tsx).

  const tournaments = await listTournamentsForClub(club.id);

  const visibleMembers = club.memberships.filter((m) => m.status !== "REMOVED");
  const activeMemberCount = club.memberships.filter(
    (m) => m.status === "ACTIVE",
  ).length;
  const activeTournamentCount = tournaments.filter(
    (t) => t.status === "ACTIVE",
  ).length;
  const showTour = !(await hasCompletedOnboardingTour(user.id));

  const stats = [
    { label: "Members", value: visibleMembers.length },
    {
      label: `Active tournament${activeTournamentCount === 1 ? "" : "s"}`,
      value: activeTournamentCount,
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        {myMembership.role === "ADMIN" &&
          !myMembership.setupChecklistDismissedAt && (
            <SetupChecklist
              clubId={club.id}
              membershipId={myMembership.id}
              clubName={club.name}
              inviteCode={club.inviteCode}
              activeMemberCount={activeMemberCount}
              hasAnyTournament={tournaments.length > 0}
            />
          )}
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <Link
              href="/clubs"
              className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              ← All your clubs
            </Link>
            <CardTitle as="h1" className="text-2xl">
              {club.name}
            </CardTitle>
            {myMembership.role === "ADMIN" && (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                data-tour-anchor="invite-code"
              >
                <span className="eyebrow">Invite code</span>
                <code className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-sm font-bold tracking-[0.15em] text-primary">
                  {club.inviteCode}
                </code>
                <CopyButton value={club.inviteCode} label="Code" />
                <RegenerateInviteCodeButton clubId={club.id} />
              </div>
            )}
          </CardHeader>
          <CardContent className="pt-6">
            <div className="grid grid-cols-2 gap-3">
              {stats.map((s) => (
                <div key={s.label} className="stat-tile">
                  <div className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
                    {s.value}
                  </div>
                  <div className="eyebrow mt-1 uppercase">{s.label}</div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card data-tour-anchor="members">
          <CardHeader>
            <span className="eyebrow">MEMBERS ({visibleMembers.length})</span>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {visibleMembers.map((m) => {
                const canEditSkill =
                  m.status === "ACTIVE" &&
                  (m.userId === user.id || myMembership.role === "ADMIN");
                return (
                  <li key={m.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {m.name}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={
                            m.role === "ADMIN" ? "default" : "secondary"
                          }
                        >
                          {m.role} · {m.status}
                          {m.skillLevel ? ` · SKILL ${m.skillLevel}` : ""}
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
                        <CollapsibleTrigger className="group/skill-trigger inline-flex w-fit items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground">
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

        <Card data-tour-anchor="tournaments">
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <span className="eyebrow">TOURNAMENTS</span>
            {myMembership.role === "ADMIN" && (
              <Button
                size="sm"
                nativeButton={false}
                render={
                  <Link
                    href={`/clubs/${club.id}/tournaments`}
                  />
                }
              >
                Manage tournaments
              </Button>
            )}
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {activeTournamentCount === 0 && tournaments.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No tournaments yet.
              </p>
            ) : (
              tournaments.slice(0, 4).map((t) => (
                <Link
                  key={t.id}
                  href={`/clubs/${club.id}/tournaments/${t.id}`}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3 transition-colors hover:border-primary/40"
                >
                  <span className="font-medium">{t.title}</span>
                  <Badge
                    variant="secondary"
                    className={
                      t.status === "ACTIVE"
                        ? "border-success/40 bg-success/10 text-success"
                        : undefined
                    }
                  >
                    {t.status}
                  </Badge>
                </Link>
              ))
            )}
            {myMembership.role === "ADMIN" && (
              <div className="border-t border-border pt-4">
                <DeleteClubButton clubId={club.id} />
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {showTour && <WelcomeTour role={myMembership.role} />}
    </main>
  );
}
