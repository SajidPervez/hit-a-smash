import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { getLiveMatch } from "@/server/tournaments/liveScoreService";
import { Card, CardHeader } from "@/components/ui/card";
import LiveBadge from "@/components/LiveBadge";
import { assignEntrantBadges, formatEntrantLabel } from "@/lib/entrantColors";
import { roundLabel } from "@/lib/rounds";
import LiveScoringClient from "./LiveScoringClient";

export default async function LiveScoringPage({
  params,
}: {
  params: Promise<{ clubId: string; tournamentId: string; matchId: string }>;
}) {
  const { clubId, tournamentId, matchId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const [tournament, club] = await Promise.all([
    getTournamentById(tournamentId),
    getClubDetail(clubId),
  ]);
  if (!tournament || tournament.clubId !== clubId || !club) notFound();

  const match = tournament.matches.find((m) => m.id === matchId);
  if (!match) notFound();

  const isAdmin = club.memberships.some(
    (m) => m.userId === user.id && m.role === "ADMIN",
  );
  const isParticipant = (entrantId: string | null) => {
    if (!entrantId) return false;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.some((m) => m.userId === user.id) ?? false;
  };
  const canScore =
    isAdmin || isParticipant(match.entrantAId) || isParticipant(match.entrantBId);
  if (!canScore) notFound();

  const live = await getLiveMatch(matchId);
  const badgesByEntrant = assignEntrantBadges(tournament.entrants);
  // Who is actually on court for a side (a rotating trio's two fielded
  // members, or a substituted reserve), if a lineup was set for this match.
  const fieldedFor = (entrantId: string) => {
    const rows = match.lineups.filter((l) => l.entrantId === entrantId);
    if (rows.length === 0) return null;
    return rows.map((l) => {
      const member = club.memberships.find((m) => m.id === l.membershipId);
      return { name: member?.name ?? "Unknown", skillLevel: member?.skillLevel ?? null };
    });
  };
  const labelFor = (entrantId: string | null) => {
    if (!entrantId) return null;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    const fielded = fieldedFor(entrantId);
    if (fielded) return formatEntrantLabel(fielded, entrant?.name);
    return entrant ? formatEntrantLabel(entrant.members, entrant.name) : null;
  };
  // Full "name (skill) & name (skill)…" labels get unreadably long for
  // teams, so the +1 scoring buttons use the entrant's badge identity.
  const buttonLabelFor = (entrantId: string | null) => {
    if (!entrantId) return null;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    const fielded = fieldedFor(entrantId);
    // A team name is short enough for a button and says more than a colour.
    if (entrant?.name) return entrant.name;
    if (fielded) return formatEntrantLabel(fielded);
    if (!entrant) return null;
    const badge = badgesByEntrant.get(entrant.id);
    if (entrant.members.length > 2 && badge) {
      return `Team ${badge.number} · ${badge.colorName}`;
    }
    return formatEntrantLabel(entrant.members);
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={`/clubs/${clubId}/tournaments/${tournamentId}`}
                className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              >
                <ArrowLeftIcon className="size-4" />
                Back to bracket
              </Link>
              {!live.locked && <LiveBadge />}
            </div>
            <span className="eyebrow pt-1 text-primary">
              {tournament.format} ·{" "}
              {match.stage === "GROUP"
                ? `Group · Round ${match.round}`
                : roundLabel(
                    tournament.matches.filter(
                      (m) =>
                        m.round === match.round && m.stage === match.stage,
                    ).length,
                  )}
            </span>
          </CardHeader>
        </Card>

        <LiveScoringClient
          matchId={matchId}
          initial={live}
          entrantABadge={
            match.entrantAId ? badgesByEntrant.get(match.entrantAId) : undefined
          }
          entrantBBadge={
            match.entrantBId ? badgesByEntrant.get(match.entrantBId) : undefined
          }
          entrantALabel={labelFor(match.entrantAId)}
          entrantBLabel={labelFor(match.entrantBId)}
          entrantAButtonLabel={buttonLabelFor(match.entrantAId)}
          entrantBButtonLabel={buttonLabelFor(match.entrantBId)}
          userSide={
            isParticipant(match.entrantAId)
              ? "A"
              : isParticipant(match.entrantBId)
                ? "B"
                : null
          }
          entrantAWins={match.winnerId === match.entrantAId}
        />
      </div>
    </main>
  );
}
