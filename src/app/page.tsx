import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import LeaderboardPreview from "./LeaderboardPreview";
import LoginForm from "./login/LoginForm";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function Home() {
  const user = await getCurrentUserFromCookies();

  if (!user) {
    return <LoginForm />;
  }

  const clubs = await listClubsForUser(user.id);

  if (clubs.length === 0) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
        <Card>
          <CardHeader>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Hit-a-Smash
            </span>
            <CardTitle as="h1" className="text-2xl">
              Welcome, {user.name}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              You haven&apos;t joined a club yet.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href="/clubs/new" className={buttonVariants()}>
                Create a club
              </Link>
              <Link
                href="/clubs/join"
                className={buttonVariants({ variant: "secondary" })}
              >
                Join a club
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  const activeClub = clubs.find((c) => c.id === user.activeClubId) ?? clubs[0];

  const [tournaments, singles, doubles, team] = await Promise.all([
    listTournamentsForClub(activeClub.id),
    getClubLeaderboard(activeClub.id, "SINGLES"),
    getClubLeaderboard(activeClub.id, "DOUBLES"),
    getClubLeaderboard(activeClub.id, "TEAM"),
  ]);
  const activeTournaments = tournaments.filter((t) => t.status === "ACTIVE");
  const featuredTournament = activeTournaments[0] ?? tournaments[0] ?? null;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <CardContent className="flex items-start justify-between gap-4">
          <div>
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Hit-a-Smash
            </span>
            <h1 className="mt-1.5 text-2xl font-semibold">
              Welcome, {user.name}
            </h1>
          </div>
          {activeClub.skillLevel != null && (
            <Badge variant="secondary" className="mt-1">
              Skill {activeClub.skillLevel}
            </Badge>
          )}
        </CardContent>
      </Card>

      <LeaderboardPreview
        clubName={activeClub.name}
        rowsByFormat={{
          SINGLES: singles.filter((row) => row.wins + row.losses > 0),
          DOUBLES: doubles.filter((row) => row.wins + row.losses > 0),
          TEAM: team.filter((row) => row.wins + row.losses > 0),
        }}
      />

      <Card>
        <CardHeader className="flex-row items-baseline justify-between gap-2 space-y-0">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {featuredTournament?.status === "ACTIVE" ? "Active" : "Latest"}{" "}
            tournament
          </span>
          <Link
            href={`/clubs/${activeClub.id}/tournaments`}
            className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
          >
            Tournaments
            <ArrowRightIcon className="size-4" />
          </Link>
        </CardHeader>
        <CardContent>
          {featuredTournament ? (
            <Link
              href={`/clubs/${activeClub.id}/tournaments/${featuredTournament.id}`}
              className="flex items-center justify-between rounded-lg border border-border px-4 py-3 transition-colors hover:bg-muted"
            >
              <span className="text-sm font-medium">
                {featuredTournament.format}
                {featuredTournament.teamSize
                  ? ` (teams of ${featuredTournament.teamSize})`
                  : ""}
              </span>
              {featuredTournament.status === "ACTIVE" ? (
                <Badge
                  variant="outline"
                  className="border-success/30 bg-success/10 text-success"
                >
                  {featuredTournament.status}
                </Badge>
              ) : (
                <Badge variant="secondary">{featuredTournament.status}</Badge>
              )}
            </Link>
          ) : (
            <div className="py-8 text-center">
              <p className="text-sm font-medium">No tournaments yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your club&apos;s tournaments will appear here
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
