type StandingsRowProps = {
  entrantId: string;
  rank: number;
  wins: number;
  losses: number;
  pointRatio: number;
};

export default function StandingsTable({
  rows,
  entrantName,
}: {
  rows: StandingsRowProps[];
  entrantName: (entrantId: string) => string;
}) {
  return (
    <div>
      <div className="leaderboard-row header">
        <span>#</span>
        <span>ENTRANT</span>
        <span>W</span>
        <span>L</span>
        <span>RATIO</span>
      </div>
      {rows.length === 0 && <p className="muted">No group results yet.</p>}
      {rows.map((r) => (
        <div
          key={r.entrantId}
          className={`leaderboard-row${r.rank === 1 && r.wins > 0 ? " rank-1" : ""}`}
        >
          <span>{r.rank}</span>
          <span>{entrantName(r.entrantId)}</span>
          <span>{r.wins}</span>
          <span>{r.losses}</span>
          <span>{r.pointRatio.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}
