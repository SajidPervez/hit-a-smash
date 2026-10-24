import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { TrophyIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import LiveBadge from "@/components/LiveBadge";
import CopyButton from "@/components/CopyButton";

const MIN_ACTIVE_MEMBERS = 4;

export default async function ClubTournamentsPage({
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

  // Note: no ensureActiveClub here. Visiting a club must never silently
  // rewrite the user's default club — a router.refresh() of this page after
  // switching clubs in the nav used to revert the switch (the page render
  // reset activeClubId back to this URL's club mid-refresh), leaving the nav
  // and every other page disagreeing about the current club.

  const activeCount = club.memberships.filter(
    (m) => m.status === "ACTIVE",
  ).length;
  const canCreate =
    myMembership.status === "ACTIVE" &&
    myMembership.role === "ADMIN" &&
    activeCount >= MIN_ACTIVE_MEMBERS;

  const tournaments = await listTournamentsForClub(clubId);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="eyebrow text-primary">{club.name}</span>
                <CardTitle as="h1" className="mt-1 text-2xl">
                  Tournaments
                </CardTitle>
              </div>
              {canCreate ? (
                <Button
                  nativeButton={false}
                  render={<Link href={`/clubs/${clubId}/tournaments/new`} />}
                >
                  Create tournament
                </Button>
              ) : myMembership.status === "ACTIVE" &&
                myMembership.role === "ADMIN" ? (
                <div className="flex flex-col items-end gap-1.5">
                  <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                    {activeCount}/{MIN_ACTIVE_MEMBERS} active members needed
                  </span>
                  <p className="text-xs text-muted-foreground">
                    Invite{" "}
                    {MIN_ACTIVE_MEMBERS - activeCount} more{" "}
                    {MIN_ACTIVE_MEMBERS - activeCount === 1 ? "player" : "players"}{" "}
                    to unlock tournament creation.
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-sm font-bold tracking-[0.15em] text-primary">
                      {club.inviteCode}
                    </code>
                    <CopyButton value={club.inviteCode} label="Code" />
                  </div>
                </div>
              ) : null}
            </div>
          </CardHeader>
        </Card>

        {tournaments.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
              <p className="font-heading text-lg font-semibold text-foreground">
                No tournaments yet
              </p>
              {canCreate
                ? "Kick off your first tournament with the button above."
                : myMembership.role === "ADMIN"
                  ? "Share the invite code above — once 4 members have completed onboarding, you can create your first tournament."
                  : "Tournaments will appear here once an admin creates one."}
            </CardContent>
          </Card>
        ) : (() => {
          const isFinished = (t: (typeof tournaments)[number]) =>
            t.status === "COMPLETED" || t.status === "CANCELLED";
          const ongoing = tournaments.filter((t) => !isFinished(t));
          const finished = tournaments.filter(isFinished);
          const renderRow = (t: (typeof tournaments)[number]) => (
            <Card key={t.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
                <div>
                  <div className="flex items-center gap-2 font-heading font-bold tracking-tight">
                    {isFinished(t) && (
                      <TrophyIcon className="size-4 text-gold" />
                    )}
                    <Link
                      href={`/clubs/${clubId}/tournaments/${t.id}`}
                      className="min-w-0 truncate hover:underline"
                      title={t.title}
                    >
                      {t.title}
                    </Link>
                  </div>
                  <div className="mt-1 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                    {t.format}
                    {t.teamSize ? ` · TEAMS OF ${t.teamSize}` : ""} ·{" "}
                    {t._count.entrants} ENTRANTS
                  </div>
                </div>
                <div className="flex items-center gap-3.5">
                  {t.status === "ACTIVE" ? (
                    <LiveBadge />
                  ) : (
                    <Badge variant="secondary">{t.status}</Badge>
                  )}
                  {t.status === "ENROLLING" && t.draftDraw && t.draftDrawPublishedAt && (
                    <Badge variant="outline">Draft draw published</Badge>
                  )}
                  {t.status === "ENROLLING" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      nativeButton={false}
                      render={<Link href={`/clubs/${clubId}/tournaments/${t.id}`} />}
                    >
                      Enroll / manage
                    </Button>
                  ) : (
                    <>
                      {/* The full page: entrants and team names, court schedule,
                          standings, start date and admin controls. */}
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={<Link href={`/clubs/${clubId}/tournaments/${t.id}`} />}
                      >
                        Details
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={
                          <Link href={`/matches?clubId=${clubId}&tournamentId=${t.id}`} />
                        }
                      >
                        Matches
                      </Button>
                    </>
                  )}
                </div>
              </CardContent>
            </Card>
          );
          return (
            <div className="flex flex-col gap-3">
              {ongoing.map(renderRow)}
              {finished.length > 0 && (
                <div className="flex flex-col gap-3 pt-1">
                  <span className="eyebrow">
                    COMPLETED ({finished.length})
                  </span>
                  {finished.map(renderRow)}
                </div>
              )}
            </div>
          );
        })()}
      </div>
    </main>
  );
}
