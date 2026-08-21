"use client";

import { useState } from "react";
import Link from "next/link";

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
  clubId,
  clubName,
  rowsByFormat,
}: {
  clubId: string;
  clubName: string;
  rowsByFormat: Record<Format, Row[]>;
}) {
  const [format, setFormat] = useState<Format>("SINGLES");
  const rows = rowsByFormat[format].slice(0, 3);

  return (
    <div className="card">
      <div className="header-row" style={{ alignItems: "baseline" }}>
        <span className="section-label">
          §01 · LEADERBOARD · {clubName.toUpperCase()}
        </span>
        <Link
          href={`/clubs/${clubId}/leaderboard`}
          className="mono"
          style={{ fontSize: "0.625rem", color: "var(--accent)" }}
        >
          VIEW ALL →
        </Link>
      </div>

      <div style={{ display: "flex", gap: "0.375rem" }}>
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
        <p className="muted" style={{ fontSize: "0.6875rem" }}>
          Shown per format · empty if this club has no completed tournaments yet
        </p>
      ) : (
        <div>
          <div className="leaderboard-row header">
            <span>#</span>
            <span>MEMBER</span>
            <span>W</span>
            <span>L</span>
            <span>WIN%</span>
          </div>
          {rows.map((r, i) => (
            <div
              key={r.membershipId}
              className={`leaderboard-row${i === 0 ? " rank-1" : ""}`}
              style={i > 0 ? { color: `rgba(255,255,255,${Math.max(0.4, 0.7 - i * 0.1)})` } : undefined}
            >
              <span>{i + 1}</span>
              <span>{r.name}</span>
              <span>{r.wins}</span>
              <span>{r.losses}</span>
              <span>{r.winPct === null ? "—" : `${r.winPct}%`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
