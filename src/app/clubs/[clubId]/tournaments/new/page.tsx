import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import NewTournamentForm from "./NewTournamentForm";

export default async function NewTournamentPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const club = await getClubDetail(clubId);
  if (!club) notFound();

  const membership = club.memberships.find((m) => m.userId === user.id);
  if (!membership || membership.status === "REMOVED") notFound();
  if (membership.status === "PENDING") {
    redirect(`/onboarding/${membership.id}`);
  }

  const activeMemberCount = club.memberships.filter(
    (m) => m.status === "ACTIVE",
  ).length;

  return (
    <NewTournamentForm
      clubId={clubId}
      activeMemberCount={activeMemberCount}
    />
  );
}
