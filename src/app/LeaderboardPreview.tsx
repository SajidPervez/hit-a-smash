"use client";

import { useState } from "react";

type Row = {
  membershipId: string;
  name: string;
  wins: number;
  losses: number;
  winPct: number | null;
};

type Format = "SINGLES" | "DOUBLES" | "TEAM";

const FORMAT_LABELS: Record<Format, string> = {
  SINGLES: "SINGLES",
  DOUBLES: "DOUBLES",
  TEAM: "TEAMS",
};

export default function LeaderboardPreview({
  clubName,
  rowsByFormat,
}: {
  clubName: string;
  rowsByFormat: Record<Format, Row[]>;
}) {
  const [format, setFormat] = useState<Format>("DOUBLES");
  const rows = rowsByFormat[format].slice(0, 10);

  return (
    <div className="card">
      <div className="header-row" style={{ alignItems: "baseline" }}>
        <span className="section-label">
          §01 · LEADERBOARD · {clubName.toUpperCase()}
        </span>
      </div>

      <div style={{ display: "flex", gap: "0.375rem", flexWrap: "wrap" }}>
        {(Object.keys(FORMAT_LABELS) as Format[]).map((f) => (
          <button
            key={f}
            type="button"
            className={`format-pill${format === f ? " active" : ""}`}
            onClick={() => setFormat(f)}
          >
            {FORMAT_LABELS[f]}
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="empty-state">
          <p className="empty-state-title">
            No {FORMAT_LABELS[format].toLowerCase()} records yet
          </p>
          <p className="empty-state-subtitle">
            Leaderboard stats appear after scores are recorded
          </p>
        </div>
      ) : (
        <div className="leaderboard-table">
          <div className="leaderboard-row header">
            <span>#</span>
            <span>MEMBER</span>
            <span>W</span>
            <span>L</span>
            <span>WIN%</span>
          </div>
          {rows.map((row, index) => (
            <div
              key={row.membershipId}
              className={`leaderboard-row${index === 0 ? " rank-1" : ""}`}
              style={
                index > 0
                  ? {
                      color: `rgba(255,255,255,${Math.max(0.4, 0.7 - index * 0.1)})`,
                    }
                  : undefined
              }
            >
              <span>{index + 1}</span>
              <span>{row.name}</span>
              <span>{row.wins}</span>
              <span>{row.losses}</span>
              <span>{row.winPct === null ? "—" : `${row.winPct}%`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
