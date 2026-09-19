import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { ensureActiveClub } from "@/server/membership/membershipService";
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

  const activeCount = club.memberships.filter(
    (m) => m.status === "ACTIVE",
  ).length;
  const canCreate =
    myMembership.status === "ACTIVE" &&
    myMembership.role === "ADMIN" &&
    activeCount >= MIN_ACTIVE_MEMBERS;

  const tournaments = await listTournamentsForClub(clubId);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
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
                <span className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                  {activeCount}/{MIN_ACTIVE_MEMBERS} active members needed
                </span>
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
                : "Tournaments will appear here once an admin creates one."}
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {tournaments.map((t) => {
              const isFinished =
                t.status === "COMPLETED" || t.status === "CANCELLED";
              return (
                <Card
                  key={t.id}
                  className={isFinished ? "opacity-60" : undefined}
                >
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
                    <div>
                      <div className="font-heading font-bold tracking-tight">
                        {t.title}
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
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={
                          <Link
                            href={
                              t.status === "ENROLLING"
                                ? `/clubs/${clubId}/tournaments/${t.id}`
                                : `/matches?clubId=${clubId}&tournamentId=${t.id}`
                            }
                          />
                        }
                      >
                        {t.status === "ENROLLING" ? "Enroll / manage" : "Matches"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
