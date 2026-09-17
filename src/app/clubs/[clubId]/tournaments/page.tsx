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

  const activeCount = club.memberships.filter((m) => m.status === "ACTIVE").length;
  const canCreate =
    myMembership.status === "ACTIVE" &&
    myMembership.role === "ADMIN" &&
    activeCount >= MIN_ACTIVE_MEMBERS;

  const tournaments = await listTournamentsForClub(clubId);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <div>
              <CardTitle>Tournaments</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">{club.name}</p>
            </div>
            {canCreate ? (
              <Button
                nativeButton={false}
                render={<Link href={`/clubs/${clubId}/tournaments/new`} />}
              >
                Create tournament
              </Button>
            ) : myMembership.status === "ACTIVE" && myMembership.role === "ADMIN" ? (
              <span className="text-xs text-muted-foreground">
                {activeCount}/{MIN_ACTIVE_MEMBERS} active members needed
              </span>
            ) : null}
          </CardContent>
        </Card>

        {tournaments.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No tournaments yet.
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {tournaments.map((t) => {
              const isFinished = t.status === "COMPLETED" || t.status === "CANCELLED";
              return (
                <Card key={t.id} className={isFinished ? "opacity-60" : undefined}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                    <div>
                      <div className="font-medium text-foreground">{t.title}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t.format}
                        {t.teamSize ? ` · teams of ${t.teamSize}` : ""} ·{" "}
                        {t._count.entrants} entrants
                      </div>
                    </div>
                    <div className="flex items-center gap-3.5">
                      <Badge
                        variant={t.status === "ACTIVE" ? "outline" : "secondary"}
                        className={
                          t.status === "ACTIVE"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500"
                            : undefined
                        }
                      >
                        {t.status}
                      </Badge>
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
