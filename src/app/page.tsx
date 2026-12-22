import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, TrophyIcon, UsersIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { listTournamentsForClub } from "@/server/tournaments/tournamentService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import { getClubActivitySummary } from "@/server/activity/activityService";
import { getHomeStandings } from "@/server/tournaments/homeStandings";
import { getTournamentChampion } from "@/server/tournaments/champion";
import StandingsTable from "./clubs/[clubId]/tournaments/[tournamentId]/StandingsTable";
import LeaderboardPreview from "./LeaderboardPreview";
import ActivityHomeSummary from "./ActivityHomeSummary";
import LiveBadge from "@/components/LiveBadge";
import BrandMark from "@/components/BrandMark";
import LandingPage from "@/components/landing/LandingPage";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatDisplayName } from "@/lib/displayName";
import {
  HOME_DESCRIPTION,
  HOME_TITLE,
} from "@/components/landing/content";

/**
 * The signed-out landing page is the search-facing page, so it gets its own
 * title and description. Signed-in people see their dashboard here and keep
 * the app-wide defaults from the root layout.
 */
export async function generateMetadata(): Promise<Metadata> {
  const user = await getCurrentUserFromCookies();
  if (user) return {};
  return {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    alternates: { canonical: "/" },
    // openGraph replaces the root layout's object wholesale, so repeat the image.
    openGraph: {
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      type: "website",
      images: [{ url: "/landing/dashboard.jpg", width: 1305, height: 924 }],
    },
  };
}

export default async function Home() {
  const user = await getCurrentUserFromCookies();

  // Signed-out visitors get the public landing page; sign-in lives at /login.
  if (!user) {
    return <LandingPage />;
  }

  const clubs = await listClubsForUser(user.id);

  if (clubs.length === 0) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <BrandMark className="text-lg" iconClassName="size-5" />
            <CardTitle as="h1" className="text-2xl">
              Welcome, {formatDisplayName(user.name)}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 pt-6">
            <p className="text-sm text-muted-foreground">
              You haven&apos;t joined a club yet. Create one for your crew, or
              join with an invite code.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link href="/clubs/new" className={buttonVariants({ size: "lg" })}>
                Create a club
              </Link>
              <Link
                href="/clubs/join"
                className={buttonVariants({ variant: "outline", size: "lg" })}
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

  const [tournaments, overall, singles, doubles, team, activitySummary] = await Promise.all([
    listTournamentsForClub(activeClub.id),
    getClubLeaderboard(activeClub.id),
    getClubLeaderboard(activeClub.id, "SINGLES"),
    getClubLeaderboard(activeClub.id, "DOUBLES"),
    getClubLeaderboard(activeClub.id, "TEAM"),
    getClubActivitySummary(activeClub.id, activeClub.membershipId),
  ]);
  const myRow = overall.find(
    (row) => row.membershipId === activeClub.membershipId,
  );
  const myRank = overall
    .filter((row) => row.wins + row.losses > 0)
    .findIndex((row) => row.membershipId === activeClub.membershipId);
  const activeTournaments = tournaments.filter((t) => t.status === "ACTIVE");
  const featuredTournament = activeTournaments[0] ?? tournaments[0] ?? null;
  const isFeaturedLive = featuredTournament?.status === "ACTIVE";
  const [homeStandings, champion] = featuredTournament
    ? await Promise.all([
        getHomeStandings(featuredTournament),
        getTournamentChampion(featuredTournament),
      ])
    : [null, null];

  const stats = [
    {
      label: "YOUR RANK",
      value: myRank >= 0 ? `#${myRank + 1}` : "—",
      accent: myRank >= 0,
    },
    {
      label: "W–L",
      value:
        myRow && myRow.wins + myRow.losses > 0
          ? `${myRow.wins}–${myRow.losses}`
          : "—",
      accent: false,
    },
    {
      label: "WIN RATE",
      value:
        myRow && myRow.winPct !== null && myRow.wins + myRow.losses > 0
          ? `${myRow.winPct}%`
          : "—",
      accent: false,
    },
  ];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span className="eyebrow text-primary">
                {activeClub.name} · BADMINTON
              </span>
              <CardTitle as="h1" className="mt-1 text-2xl sm:text-3xl">
                Welcome, {formatDisplayName(user.name)}
              </CardTitle>
            </div>
            {activeClub.skillLevel != null && (
              <Badge
                variant="secondary"
                className="mt-1"
                // The 1-5 self-assessed scale (see CONTEXT.md) isn't obvious
                // from "SKILL 4" alone — spell out the range for hover and
                // assistive tech.
                title="Self-assessed skill level, on a 1–5 scale"
                aria-label={`Club skill level ${activeClub.skillLevel} of 5`}
              >
                SKILL {activeClub.skillLevel}/5
              </Badge>
            )}
          </div>
        </CardHeader>

        <CardContent className="pt-6">
          <div className="grid grid-cols-3 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="stat-tile flex flex-col justify-center">
                <div
                  className={cn(
                    "font-heading text-2xl font-bold tracking-tight sm:text-3xl",
                    s.accent && "text-primary",
                  )}
                >
                  {s.value}
                </div>
                <div className="eyebrow mt-1 whitespace-nowrap">{s.label}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        {/* Match Center sits above the fold: tournaments are the core loop,
            leaderboard/activity are browse content. */}
        <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
          <span className="eyebrow">
            MATCH CENTER{tournaments.length > 1 ? ` (${tournaments.length})` : ""}
          </span>
        </CardHeader>
        <CardContent>
          {featuredTournament ? (
            <Link
              href={`/clubs/${activeClub.id}/tournaments/${featuredTournament.id}`}
              className="group flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-elevated px-4 py-4 transition-colors hover:border-primary/40"
            >
              <div className="min-w-0">
                <div className="font-heading text-lg font-bold tracking-tight sm:text-xl">
                  {featuredTournament.title ?? featuredTournament.format}
                </div>
                <div className="mt-1 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
                  {featuredTournament.format}
                  {featuredTournament.teamSize
                    ? ` · TEAMS OF ${featuredTournament.teamSize}`
                    : ""}{" "}
                  · {featuredTournament._count?.entrants ?? 0} ENTRANTS
                </div>
                {champion && (
                  <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-gold">
                    <TrophyIcon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="eyebrow text-gold">CHAMPION</span>
                    {champion.teamName ? (
                      <>
                        <strong className="font-heading text-base font-bold">
                          {champion.teamName}
                        </strong>
                        <span className="text-muted-foreground">
                          {champion.playerNames.join(" & ")}
                        </span>
                      </>
                    ) : (
                      <strong className="font-heading text-base font-bold">
                        {champion.playerNames.join(" & ")}
                      </strong>
                    )}
                  </p>
                )}
              </div>
              {/* Status lives in the row as a badge, so the link affordance
                  (chevron) never reads like a status word. */}
              <span className="inline-flex items-center gap-2">
                {isFeaturedLive ? (
                  <LiveBadge />
                ) : (
                  <Badge variant="secondary">
                    {featuredTournament.status}
                  </Badge>
                )}
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </span>
            </Link>
          ) : (
            <div className="py-8 text-center">
              <p className="font-heading text-lg font-semibold">
                No tournaments yet
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Your club&apos;s tournaments will appear here
              </p>
              {activeClub.role === "ADMIN" && (
                <Button
                  size="lg"
                  nativeButton={false}
                  render={
                    <Link href={`/clubs/${activeClub.id}/tournaments/new`} />
                  }
                  className="mt-4"
                >
                  Create tournament
                </Button>
              )}
            </div>
          )}
          {featuredTournament && (
            <Link
              href={`/clubs/${activeClub.id}/tournaments`}
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              All tournaments
              <ArrowRightIcon className="size-4" />
            </Link>
          )}
        </CardContent>
      </Card>

      {featuredTournament && homeStandings && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1 space-y-0">
            <span className="eyebrow">STANDINGS · {homeStandings.title}</span>
            <Link
              href={`/clubs/${activeClub.id}/tournaments/${featuredTournament.id}`}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
            >
              Full standings and matches
              <ArrowRightIcon className="size-4" />
            </Link>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <StandingsTable
              rows={homeStandings.rows}
              entrantName={(entrantId) =>
                homeStandings.rows.find((row) => row.entrantId === entrantId)?.name ?? "Unknown"
              }
              badgeByEntrant={(entrantId) =>
                homeStandings.rows.find((row) => row.entrantId === entrantId)?.badge
              }
              advanceCount={homeStandings.knockoutCutoff}
            />
            {homeStandings.knockoutCutoff != null && (
              <p className="text-xs text-muted-foreground">
                Top {homeStandings.knockoutCutoff} go through to the knockout.
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <ActivityHomeSummary
        clubId={activeClub.id}
        summary={activitySummary}
      />

      <LeaderboardPreview
        clubName={activeClub.name}
        rowsByFormat={{
          SINGLES: singles.filter((row) => row.wins + row.losses > 0),
          DOUBLES: doubles.filter((row) => row.wins + row.losses > 0),
          TEAM: team.filter((row) => row.wins + row.losses > 0),
        }}
      />

      {/* One club is already named in the hero and the nav — only show the
          club list when the user actually has more than one. */}
      {clubs.length > 1 && (
        <Card>
          <CardHeader>
            <span className="eyebrow">YOUR CLUBS ({clubs.length})</span>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {clubs.map((club) => (
                <li
                  key={club.id}
                  className="flex items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                >
                  <Link
                    href={`/clubs/${club.id}`}
                    className="flex min-w-0 items-center gap-2.5 font-medium text-foreground hover:text-primary"
                  >
                    <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{club.name}</span>
                    {club.id === activeClub.id && (
                      <span className="font-mono text-[0.625rem] uppercase tracking-[0.08em] text-muted-foreground">
                        · current
                      </span>
                    )}
                  </Link>
                  <Badge variant={club.role === "ADMIN" ? "default" : "secondary"}>
                    {club.role} · {club.status}
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </main>
  );
}
