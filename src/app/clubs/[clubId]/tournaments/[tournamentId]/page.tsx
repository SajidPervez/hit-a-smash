import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getTournamentById } from "@/server/tournaments/tournamentService";

export default async function TournamentPage({
  params,
}: {
  params: Promise<{ clubId: string; tournamentId: string }>;
}) {
  const { clubId, tournamentId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const tournament = await getTournamentById(tournamentId);
  if (!tournament || tournament.clubId !== clubId) notFound();

  const entrantName = (entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.map((m) => m.name).join(" & ") ?? "Unknown";
  };

  return (
    <div className="page-shell">
      <div className="card">
        <Link href={`/clubs/${clubId}`} className="muted">
          ← Back to club
        </Link>
        <h1>
          {tournament.format}
          {tournament.teamSize ? ` (teams of ${tournament.teamSize})` : ""}
        </h1>
        <span className="badge">{tournament.status}</span>
      </div>

      <div className="card">
        <h2>Entrants</h2>
        <ul className="member-list">
          {tournament.entrants.map((e) => (
            <li key={e.id} className="member-row">
              <span>{e.members.map((m) => m.name).join(" & ")}</span>
              <span className="badge">avg skill {e.avgSkill.toFixed(1)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="card">
        <h2>Round 1</h2>
        <ul className="member-list">
          {tournament.matches.map((m) => (
            <li key={m.id} className="member-row">
              <span>
                {entrantName(m.entrantAId)} vs {entrantName(m.entrantBId)}
              </span>
              {m.winnerId && <span className="badge">winner recorded</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
