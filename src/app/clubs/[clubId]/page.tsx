import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import { getActiveEnrollmentsForMembers } from "@/server/membership/enrollmentInfo";
import { getClubActivitySummary } from "@/server/activity/activityService";
import MemberList from "./MemberList";
import LeaveClubButton from "./LeaveClubButton";
import CourtManager from "./CourtManager";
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
  CardDescription,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ClubTab = "members" | "tournaments" | "settings";

const TAB_KEYS: ClubTab[] = ["members", "tournaments", "settings"];

export default async function ClubDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ clubId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { clubId } = await params;
  const { tab } = await searchParams;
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

  const isAdmin = myMembership.role === "ADMIN";
  const tournaments = await listTournamentsForClub(club.id);

  const visibleMembers = club.memberships.filter((m) => m.status !== "REMOVED");
  const activeMemberCount = club.memberships.filter(
    (m) => m.status === "ACTIVE",
  ).length;
  const activeTournamentCount = tournaments.filter(
    (t) => t.status === "ACTIVE",
  ).length;
  const showTour = !(await hasCompletedOnboardingTour(user.id));

  const activitySummary = await getClubActivitySummary(
    club.id,
    myMembership.id,
  );

  // Per-member skill-dialog inputs.
  const myRatingByMember = Object.fromEntries(
    myMembership.ratingsGiven.map((r) => [r.membershipId, r.value]),
  );
  const enrollmentInfo = await getActiveEnrollmentsForMembers(
    visibleMembers.map((m) => m.id),
  );
  const enrollmentNoticesByMember: Record<
    string,
    { title: string; drawGenerated: boolean }[]
  > = {};
  for (const [membershipId, infos] of enrollmentInfo) {
    enrollmentNoticesByMember[membershipId] = infos.map((info) => ({
      title: info.title,
      drawGenerated: info.drawGenerated,
    }));
  }

  const requestedTab = TAB_KEYS.includes(tab as ClubTab)
    ? (tab as ClubTab)
    : "members";
  const activeTab: ClubTab =
    requestedTab === "settings" && !isAdmin ? "members" : requestedTab;

  const tabs: { key: ClubTab; label: string; show: boolean }[] = [
    { key: "members", label: "Members", show: true },
    { key: "tournaments", label: "Tournaments", show: true },
    { key: "settings", label: "Club settings", show: isAdmin },
  ];

  const memberListProps = {
    clubId: club.id,
    clubName: club.name,
    viewerMembershipId: myMembership.id,
    viewerIsAdmin: isAdmin,
    members: visibleMembers.map((m) => ({
      id: m.id,
      name: m.name,
      role: m.role,
      status: m.status,
      skillLevel: m.skillLevel,
      skillOverride: m.skillOverride,
      calculatedSkill: m.calculatedSkill,
      peerRatingAverage: m.peerRatingAverage,
      peerRatingCount: m.peerRatingCount,
    })),
    myRatingByMember,
    enrollmentNoticesByMember,
  };

  const tournamentsCard = (
    <Card data-tour-anchor="tournaments">
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <span className="text-sm font-semibold text-foreground">
          Tournaments
        </span>
        {isAdmin && (
          <Button
            size="sm"
            variant="outline"
            nativeButton={false}
            render={<Link href={`/clubs/${club.id}/tournaments`} />}
          >
            Manage tournaments
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {tournaments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No tournaments yet.
          </p>
        ) : (
          tournaments.map((t) => (
            <Link
              key={t.id}
              href={`/clubs/${club.id}/tournaments/${t.id}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-3 transition-colors hover:border-primary/40"
            >
              <span className="text-sm font-medium">{t.title}</span>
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
      </CardContent>
    </Card>
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        {isAdmin &&
          activeTab === "members" &&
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
            <p className="text-sm text-muted-foreground">
              {visibleMembers.length} member
              {visibleMembers.length === 1 ? "" : "s"} · {activeTournamentCount}{" "}
              active tournament{activeTournamentCount === 1 ? "" : "s"}
              {activitySummary.hasFreshActivity
                ? ` · ${activitySummary.newCount} new update${activitySummary.newCount === 1 ? "" : "s"}`
                : ""}
            </p>
            {isAdmin && (
              <div
                className="flex flex-wrap items-center gap-2 pt-1"
                data-tour-anchor="invite-code"
              >
                <span className="text-sm text-muted-foreground">
                  Invite code
                </span>
                <code className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-sm font-bold tracking-[0.15em] text-primary">
                  {club.inviteCode}
                </code>
                <CopyButton
                  value={club.inviteCode}
                  label="Copy invite code"
                  ariaLabel="Copy invite code"
                />
              </div>
            )}
          </CardHeader>
          <CardContent className="pt-6">
            <nav aria-label="Club sections">
              <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-foreground/5 bg-black/5 p-1 dark:bg-black/25">
                {tabs
                  .filter((t) => t.show)
                  .map((t) => (
                    <Link
                      key={t.key}
                      href={`/clubs/${club.id}${t.key === "members" ? "" : `?tab=${t.key}`}`}
                      aria-current={activeTab === t.key ? "page" : undefined}
                      className={cn(
                        "rounded-md px-3.5 py-1.5 text-[0.8125rem] font-semibold text-muted-foreground transition-colors hover:text-foreground",
                        activeTab === t.key && "bg-elevated text-foreground",
                      )}
                    >
                      {t.label}
                    </Link>
                  ))}
              </div>
            </nav>
          </CardContent>
        </Card>

        {activeTab === "members" && (
          <>
            <Card data-tour-anchor="members">
              <CardHeader>
                <span className="text-sm font-semibold text-foreground">
                  Members ({visibleMembers.length})
                </span>
                <CardDescription>
                  Club skill is each player&apos;s assigned level — the average
                  of their self-assessment and member ratings, rounded to a
                  whole number. Tournament seeding uses this value when a draw
                  is generated.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <MemberList {...memberListProps} />
              </CardContent>
              {!isAdmin && (
                <CardFooter>
                  <LeaveClubButton clubId={club.id} />
                </CardFooter>
              )}
            </Card>
            {tournamentsCard}
          </>
        )}

        {activeTab === "tournaments" && tournamentsCard}

        {activeTab === "settings" && isAdmin && (
          <>
            <CourtManager clubId={club.id} courts={club.courts} />
            <Card>
              <CardHeader>
                <span className="text-sm font-semibold text-foreground">
                  Invite code
                </span>
                <CardDescription>
                  Share this code so new members can join. Regenerating gives
                  the club a new code — the old one stops working for new joins
                  right away, and members who already joined are unaffected.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center gap-3">
                <code className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-sm font-bold tracking-[0.15em] text-primary">
                  {club.inviteCode}
                </code>
                <CopyButton
                  value={club.inviteCode}
                  label="Copy invite code"
                  ariaLabel="Copy invite code"
                />
                <RegenerateInviteCodeButton clubId={club.id} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <span className="text-sm font-semibold text-destructive">
                  Danger zone
                </span>
                <CardDescription>
                  Deleting a club with tournament history archives it instead —
                  records are kept. Clubs without tournaments are erased.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DeleteClubButton clubId={club.id} />
              </CardContent>
            </Card>
          </>
        )}
      </div>
      {showTour && activeTab === "members" && (
        <WelcomeTour role={myMembership.role} />
      )}
    </main>
  );
}