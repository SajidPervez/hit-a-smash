import React from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getTournamentById } from "@/server/tournaments/tournamentService";
import { listEnrollments } from "@/server/tournaments/enrollmentService";
import { getGroupStandings } from "@/server/tournaments/groupMatchService";
import ScoreEntryForm from "./ScoreEntryForm";
import CancelTournamentButton from "./CancelTournamentButton";
import PauseTournamentButton from "./PauseTournamentButton";
import EnrollmentPanel from "./EnrollmentPanel";
import FinalizePanel from "./FinalizePanel";
import StandingsTable from "./StandingsTable";
import MatchGamesPanel from "./MatchGamesPanel";
import ForfeitButton from "./ForfeitButton";
import { getPendingBracketRounds } from "./pendingBracketRounds";
import { getRequiredMembersForCutoff } from "@/lib/tournamentCapacity";

export default async function TournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ clubId: string; tournamentId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { clubId, tournamentId } = await params;
  const { view } = await searchParams;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const [tournament, club] = await Promise.all([
    getTournamentById(tournamentId),
    getClubDetail(clubId),
  ]);
  if (!tournament || tournament.clubId !== clubId || !club) notFound();

  const isAdmin = club.memberships.some(
    (m) =>
      m.userId === user.id &&
      m.role === "ADMIN" &&
      m.status === "ACTIVE",
  );
  const currentMembershipId =
    club.memberships.find((m) => m.userId === user.id)?.id ?? null;

  const enrolledMembers =
    tournament.status === "ENROLLING" ? await listEnrollments(tournamentId) : [];
  const standings =
    tournament.structure === "GROUP_KNOCKOUT" && tournament.status !== "ENROLLING"
      ? (await getGroupStandings(tournamentId)).standings
      : [];
  const enrolledIds = new Set(enrolledMembers.map((e) => e.membershipId));
  const notEnrolledActiveMembers = club.memberships
    .filter((m) => m.status === "ACTIVE" && !enrolledIds.has(m.id))
    .map((m) => ({ membershipId: m.id, name: m.name }));

  const entrantName = (entrantId: string | null) => {
    if (!entrantId) return "Bye";
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.map((m) => m.name).join(" & ") ?? "Unknown";
  };

  const isParticipant = (entrantId: string | null) => {
    if (!entrantId) return false;
    const entrant = tournament.entrants.find((e) => e.id === entrantId);
    return entrant?.members.some((m) => m.userId === user.id) ?? false;
  };

  const userIsEntrant = tournament.entrants.some((e) =>
    e.members.some((m) => m.userId === user.id),
  );
  const mode = userIsEntrant && view !== "all" ? "mine" : "all";

  const rounds = [...new Set(tournament.matches.map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  const pendingBracketRounds =
    tournament.structure === "SINGLE_ELIMINATION"
      ? getPendingBracketRounds(
          tournament.entrants.length,
          rounds,
        )
      : [];
  const groupRounds = [
    ...new Set(
      tournament.matches.filter((m) => m.stage === "GROUP").map((m) => m.round),
    ),
  ].sort((a, b) => a - b);
  const knockoutMatches = tournament.matches.filter((m) => m.stage === "KNOCKOUT");
  const knockoutRounds = [...new Set(knockoutMatches.map((m) => m.round))].sort(
    (a, b) => a - b,
  );
  const finalMatch =
    tournament.structure === "GROUP_KNOCKOUT"
      ? knockoutMatches[knockoutMatches.length - 1]
      : tournament.matches[tournament.matches.length - 1];

  const minimumEnrollmentCount =
    tournament.structure === "GROUP_KNOCKOUT" && tournament.knockoutCutoff
      ? Math.max(
          4,
          getRequiredMembersForCutoff(
            tournament.knockoutCutoff,
            tournament.format,
            tournament.teamSize,
          ),
        )
      : 4;

  return (
    <div className="page-shell">
      <div className="card">
        <Link href={`/clubs/${clubId}`} className="back-link">
          ← Back to club
        </Link>
        <div className="header-row" style={{ alignItems: "baseline" }}>
          <div>
            <h1>{tournament.title}</h1>
            <p className="muted" style={{ marginTop: "0.25rem" }}>
              {tournament.format}
              {tournament.teamSize ? ` · teams of ${tournament.teamSize}` : ""}
            </p>
          </div>
          <span
            className={
              tournament.status === "ACTIVE"
                ? "badge badge-success"
                : tournament.status === "PAUSED"
                  ? "badge badge-paused"
                  : "badge"
            }
          >
            {tournament.status}
          </span>
        </div>
        <p className="muted">
          {tournament.structure === "SINGLE_ELIMINATION"
            ? "Single elimination — winners advance; an unmatched entrant receives a knockout bye."
            : `Group + knockout — every entrant pair plays once; an odd group has a rest round, then the top ${tournament.knockoutCutoff} advance.`}
        </p>
        {tournament.status === "COMPLETED" && finalMatch?.winnerId && (
          <p>
            🏆 Champion: <strong>{entrantName(finalMatch.winnerId)}</strong>
          </p>
        )}
        {isAdmin &&
          (tournament.status === "ACTIVE" || tournament.status === "ENROLLING") && (
            <div className="tournament-admin-actions">
              <PauseTournamentButton tournamentId={tournament.id} />
              <CancelTournamentButton
                tournamentId={tournament.id}
                label="Archive tournament"
              />
            </div>
          )}
        {isAdmin && tournament.status === "PAUSED" && (
          <div className="tournament-admin-actions">
            <CancelTournamentButton
              tournamentId={tournament.id}
              label="Archive tournament"
            />
          </div>
        )}
        {userIsEntrant && (
          <div className="tab-row">
            <Link
              href={`/clubs/${clubId}/tournaments/${tournamentId}?view=mine`}
              className={`tab-link${mode === "mine" ? " active" : ""}`}
            >
              MY MATCHES
            </Link>
            <Link
              href={`/clubs/${clubId}/tournaments/${tournamentId}?view=all`}
              className={`tab-link${mode === "all" ? " active" : ""}`}
            >
              ALL MATCHES
            </Link>
          </div>
        )}
      </div>

      {tournament.status === "ENROLLING" ? (
        <>
          <EnrollmentPanel
            tournamentId={tournament.id}
            enrolled={enrolledMembers}
            notEnrolled={notEnrolledActiveMembers}
            isAdmin={isAdmin}
            currentMembershipId={currentMembershipId}
            minimumEnrollmentCount={minimumEnrollmentCount}
          />
          {isAdmin && (
            <FinalizePanel
              tournamentId={tournament.id}
              enrolledRosterKey={enrolledMembers
                .map((member) => member.membershipId)
                .join(",")}
            />
          )}
        </>
      ) : (
        <div className="card">
          <span className="section-label">§01 · ENTRANTS</span>
          <div className="entrant-grid">
            {tournament.entrants.map((e) => (
              <React.Fragment key={e.id}>
                <span>{e.members.map((m) => m.name).join(" & ")}</span>
                <span>avg skill {e.avgSkill.toFixed(1)}</span>
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {tournament.structure === "SINGLE_ELIMINATION" &&
        rounds.map((round, roundIdx) => {
        const roundMatches = tournament.matches.filter(
          (m) =>
            m.round === round &&
            (mode === "all" ||
              isParticipant(m.entrantAId) ||
              isParticipant(m.entrantBId)),
        );
        if (roundMatches.length === 0) return null;

        return (
        <div className="card" key={round}>
          <span className="section-label">§{String(roundIdx + 2).padStart(2, "0")} · ROUND {round}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            {roundMatches
              .map((m) => {
                const isEligible =
                  m.entrantBId !== null &&
                  (isAdmin ||
                    isParticipant(m.entrantAId) ||
                    isParticipant(m.entrantBId));
                const isActive = tournament.status === "ACTIVE";
                const canRecord = isEligible && isActive && !m.winnerId;
                const canCorrect = isEligible && isActive && !!m.winnerId;
                const isBye = m.entrantBId === null;

                if (isBye) {
                  return (
                    <div key={m.id} className="match-box">
                      <div className="match-line">
                        <span>{entrantName(m.entrantAId)}</span>
                      </div>
                      <div className="match-line bye">vs Bye</div>
                    </div>
                  );
                }

                return (
                  <div key={m.id} className={`match-box${canRecord ? " eligible" : ""}`}>
                    <div className="match-line">
                      <span>
                        {entrantName(m.entrantAId)}
                        {m.scoreA !== null ? ` (${m.scoreA})` : ""}
                      </span>
                    </div>
                    <div className="match-line secondary">
                      <span>
                        vs {entrantName(m.entrantBId)}
                        {m.scoreB !== null ? ` (${m.scoreB})` : ""}
                      </span>
                      {m.winnerId && (
                        <span className="badge badge-accent">
                          WINNER: {entrantName(m.winnerId).toUpperCase()}
                        </span>
                      )}
                    </div>
                    {canRecord && (
                      <>
                        <ScoreEntryForm
                          matchId={m.id}
                          entrantAName={entrantName(m.entrantAId)}
                          entrantBName={entrantName(m.entrantBId)}
                        />
                        <Link
                          href={`/clubs/${clubId}/tournaments/${tournament.id}/matches/${m.id}/live`}
                          className="back-link"
                        >
                          Live score →
                        </Link>
                      </>
                    )}
                    {canCorrect && (
                      <details>
                        <summary className="muted">Edit result</summary>
                        <ScoreEntryForm
                          matchId={m.id}
                          entrantAName={entrantName(m.entrantAId)}
                          entrantBName={entrantName(m.entrantBId)}
                          mode="correct"
                          initialScoreA={m.scoreA ?? undefined}
                          initialScoreB={m.scoreB ?? undefined}
                        />
                      </details>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
        );
      })}
      {mode === "all" &&
        pendingBracketRounds.map(({ round, matchCount }) => (
          <div className="card" key={`pending-round-${round}`}>
            <span className="section-label">
              §{String(round + 1).padStart(2, "0")} · ROUND {round} · PENDING
            </span>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
              {Array.from({ length: matchCount }, (_, matchIndex) => {
                const firstSlot = matchIndex * 2 + 1;
                return (
                  <div className="match-box" key={`pending-${round}-${matchIndex}`}>
                    <div className="match-line">
                      <span className="muted">
                        Winner of Round {round - 1}, Match {firstSlot}
                      </span>
                    </div>
                    <div className="match-line secondary">
                      <span className="muted">
                        vs Winner of Round {round - 1}, Match {firstSlot + 1}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}

      {tournament.structure === "GROUP_KNOCKOUT" && tournament.status !== "ENROLLING" && (() => {
        let sectionNumber = 1;
        const nextSection = () => String(++sectionNumber).padStart(2, "0");
        const isActive = tournament.status === "ACTIVE";

        const renderMatch = (m: (typeof tournament.matches)[number]) => {
          const isEligible =
            isAdmin || isParticipant(m.entrantAId) || isParticipant(m.entrantBId);
          const canRecord = isEligible && isActive;
          const canCorrect = isEligible && isActive;

          return (
            <div key={m.id} className={`match-box${canRecord && !m.winnerId ? " eligible" : ""}`}>
              <div className="match-line">
                <span>{entrantName(m.entrantAId)}</span>
              </div>
              <div className="match-line secondary">
                <span>vs {entrantName(m.entrantBId)}</span>
                {m.winnerId && (
                  <span className="badge badge-accent">
                    WINNER: {entrantName(m.winnerId).toUpperCase()}
                  </span>
                )}
              </div>
              {(canRecord || canCorrect) && (
                <MatchGamesPanel
                  matchId={m.id}
                  entrantAName={entrantName(m.entrantAId)}
                  entrantBName={entrantName(m.entrantBId)}
                  games={m.games}
                  winnerId={m.winnerId}
                  canRecord={canRecord}
                  canCorrect={canCorrect}
                />
              )}
              {canRecord && !m.winnerId && m.entrantBId && (
                <ForfeitButton
                  matchId={m.id}
                  entrantAId={m.entrantAId}
                  entrantAName={entrantName(m.entrantAId)}
                  entrantBId={m.entrantBId}
                  entrantBName={entrantName(m.entrantBId)}
                />
              )}
            </div>
          );
        };

        return (
          <>
            {groupRounds.map((round) => {
              const roundMatches = tournament.matches.filter(
                (m) =>
                  m.stage === "GROUP" &&
                  m.round === round &&
                  (mode === "all" ||
                    isParticipant(m.entrantAId) ||
                    isParticipant(m.entrantBId)),
              );
              const scheduledEntrantIds = new Set(
                tournament.matches
                  .filter((m) => m.stage === "GROUP" && m.round === round)
                  .flatMap((m) => [m.entrantAId, m.entrantBId].filter(Boolean)),
              );
              const restingEntrants = tournament.entrants.filter(
                (entrant) => !scheduledEntrantIds.has(entrant.id),
              );
              if (roundMatches.length === 0) return null;
              return (
                <div className="card" key={`group-${round}`}>
                  <span className="section-label">§{nextSection()} · GROUP · ROUND {round}</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    {roundMatches.map(renderMatch)}
                    {mode === "all" && restingEntrants.length > 0 && (
                      <p className="muted">
                        REST ROUND ·{" "}
                        {restingEntrants
                          .map((entrant) => entrantName(entrant.id))
                          .join(", ")}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="card">
              <span className="section-label">§{nextSection()} · STANDINGS</span>
              <StandingsTable rows={standings} entrantName={entrantName} />
            </div>

            {knockoutRounds.map((round) => {
              const roundMatches = tournament.matches.filter(
                (m) =>
                  m.stage === "KNOCKOUT" &&
                  m.round === round &&
                  (mode === "all" ||
                    isParticipant(m.entrantAId) ||
                    isParticipant(m.entrantBId)),
              );
              if (roundMatches.length === 0) return null;
              return (
                <div className="card" key={`knockout-${round}`}>
                  <span className="section-label">§{nextSection()} · KNOCKOUT · ROUND {round}</span>
                  <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                    {roundMatches.map(renderMatch)}
                  </div>
                </div>
              );
            })}
          </>
        );
      })()}
    </div>
  );
}
