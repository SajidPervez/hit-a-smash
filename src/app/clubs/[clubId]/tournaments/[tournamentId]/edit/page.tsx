import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import NewTournamentForm from "../../new/NewTournamentForm";

export default async function EditTournamentPage({
  params,
}: {
  params: Promise<{ clubId: string; tournamentId: string }>;
}) {
  const { clubId, tournamentId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const [tournament, club] = await Promise.all([
    getTournamentById(tournamentId),
    getClubDetail(clubId),
  ]);
  if (!tournament || tournament.clubId !== clubId || !club) notFound();

  const isAdmin = club.memberships.some(
    (m) => m.userId === user.id && m.role === "ADMIN" && m.status === "ACTIVE",
  );
  // Settings are only editable by an admin while the tournament is ENROLLING.
  if (!isAdmin || tournament.status !== "ENROLLING") {
    redirect(`/clubs/${clubId}/tournaments/${tournamentId}`);
  }

  const activeMemberCount = club.memberships.filter(
    (m) => m.status === "ACTIVE",
  ).length;

  return (
    <NewTournamentForm
      clubId={clubId}
      activeMemberCount={activeMemberCount}
      tournament={{
        id: tournament.id,
        title: tournament.title,
        format: tournament.format,
        teamSize: tournament.teamSize,
        structure: tournament.structure,
        knockoutCutoff: tournament.knockoutCutoff,
        bestOf3: tournament.bestOf3,
        knockoutBestOf3: tournament.knockoutBestOf3,
      }}
    />
  );
}
