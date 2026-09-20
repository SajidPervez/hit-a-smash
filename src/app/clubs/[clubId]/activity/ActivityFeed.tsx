"use client";

import { useState } from "react";
import Link from "next/link";
import { TrophyIcon } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { ActivityFeedItem } from "@/server/activity/activityService";

const REACTION_EMOJI: Record<string, string> = {
  FIRE: "🔥",
  CLAP: "👏",
  WOW: "😮",
  STRONG: "💪",
  HEART: "❤️",
};

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export default function ActivityFeed({
  initialItems,
  initialCursor,
  clubId,
  viewerMembershipId,
}: {
  initialItems: ActivityFeedItem[];
  initialCursor: string | null;
  clubId: string;
  viewerMembershipId: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);

  async function loadMore() {
    if (!cursor || loading) return;
    setLoading(true);
    try {
      const response = await fetch(
        `/api/clubs/${clubId}/activity?cursor=${encodeURIComponent(cursor)}`,
      );
      if (response.ok) {
        const page = (await response.json()) as {
          items: ActivityFeedItem[];
          nextCursor: string | null;
        };
        setItems((prev) => [...prev, ...page.items]);
        setCursor(page.nextCursor);
      }
    } finally {
      setLoading(false);
    }
  }

  async function react(activityId: string, type: string) {
    // Optimistic toggle: adjust counts immediately, correct after response.
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== activityId) return item;
        const previous = item.myReaction;
        const reactions = { ...item.reactions };
        if (previous) reactions[previous] -= 1;
        const next = previous === type ? null : (type as ActivityFeedItem["myReaction"]);
        if (next) reactions[next] += 1;
        return { ...item, reactions, myReaction: next };
      }),
    );
    await fetch(`/api/activity/${activityId}/reaction`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type }),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted-foreground">
            <p className="font-heading text-lg font-semibold text-foreground">
              No activity yet
            </p>
            Record match results and run tournaments — they&apos;ll show up here.
          </CardContent>
        </Card>
      )}

      {items.map((item) => (
        <Card key={item.id} className={item.type === "TOURNAMENT_COMPLETED" ? "border-gold/40" : undefined}>
          <CardContent className="pt-5">
            {item.type === "MATCH_COMPLETED" ? (
              <MatchCard item={item} onReact={react} viewerMembershipId={viewerMembershipId} clubId={clubId} />
            ) : item.type === "TOURNAMENT_COMPLETED" ? (
              <ChampionCard item={item} onReact={react} clubId={clubId} />
            ) : item.type === "TOURNAMENT_STARTED" ? (
              <TournamentEventCard item={item} onReact={react} clubId={clubId} />
            ) : item.type === "KNOCKOUT_STARTED" ? (
              <TournamentEventCard item={item} onReact={react} clubId={clubId} />
            ) : item.type === "PLAYER_MILESTONE" ? (
              <MilestoneCard item={item} onReact={react} />
            ) : item.type === "PARTNERSHIP_MILESTONE" ? (
              <MilestoneCard item={item} onReact={react} />
            ) : null}
            <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
              <span>{relativeTime(item.createdAt.toISOString())}</span>
            </div>
          </CardContent>
        </Card>
      ))}

      {cursor && (
        <button
          type="button"
          onClick={loadMore}
          disabled={loading}
          className="mx-auto rounded-md border border-border px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          {loading ? "Loading…" : "Load more activity"}
        </button>
      )}
    </div>
  );
}

function MatchCard({
  item,
  onReact,
  clubId,
}: {
  item: ActivityFeedItem;
  onReact: (id: string, type: string) => void;
  clubId: string;
  viewerMembershipId: string;
}) {
  const meta = item.metadata as
    | {
        entrantAName?: string;
        entrantBName?: string;
        winnerName?: string;
        tournamentTitle?: string;
        round?: number;
        stage?: string;
        roundLabel?: string;
        forfeited?: boolean;
      }
    | null;
  const match = item.match;
  const scores = match?.scores ?? [];
  // Multi-game: show games won per side; single-game: the game score.
  const gamesWon = scores.reduce(
    (acc, s) => {
      if (s.scoreA > s.scoreB) acc.A += 1;
      else acc.B += 1;
      return acc;
    },
    { A: 0, B: 0 },
  );
  const sideId = (index: 0 | 1) => match?.entrants[index]?.id;
  const displayScore = (entrantId: string) => {
    if (scores.length === 0) return "–";
    if (scores.length > 1) {
      return entrantId === sideId(0) ? gamesWon.A : gamesWon.B;
    }
    return entrantId === sideId(0) ? scores[0].scoreA : scores[0].scoreB;
  };
  const nameFor = (entrantId: string) =>
    entrantId === sideId(0)
      ? (meta?.entrantAName ??
        item.match?.entrants[0]?.players.map((p) => p.name).join(" & "))
      : (meta?.entrantBName ??
        item.match?.entrants[1]?.players.map((p) => p.name).join(" & "));

  return (
    <div>
      <span className="eyebrow">🏸 MATCH RESULT</span>
      <Link
        href={`/matches?clubId=${clubId}&tournamentId=${item.tournament?.id ?? ""}&view=all`}
        className="mt-3 block rounded-lg border border-border bg-elevated px-3.5 py-3 transition-colors hover:border-primary/40"
      >
        <div className="divide-y divide-border/60">
          {(match?.entrants ?? []).map((entrant) => {
            const isWinner = match?.winnerId === entrant.id;
            return (
              <div
                key={entrant.id}
                className="flex items-center justify-between gap-3 py-1"
              >
                <span
                  className={
                    isWinner
                      ? "text-sm font-semibold text-primary"
                      : "text-sm text-foreground/70"
                  }
                >
                  {nameFor(entrant.id)}
                </span>
                <span
                  className={
                    isWinner
                      ? "font-heading text-xl font-bold tabular-nums text-primary"
                      : "font-heading text-xl font-bold tabular-nums text-muted-foreground"
                  }
                >
                  {displayScore(entrant.id)}
                </span>
              </div>
            );
          })}
        </div>
        {scores.length > 1 && (
          <p className="mt-2 font-mono text-xs text-muted-foreground">
            {scores.map((s) => `${s.scoreA}-${s.scoreB}`).join(" · ")}
          </p>
        )}
      </Link>

      <p className="mt-2.5 text-sm text-muted-foreground">
        {meta?.tournamentTitle}
        {meta?.roundLabel ? ` · ${meta.roundLabel}` : ""}
        {meta?.forfeited ? " · forfeited" : ""}
      </p>

      {item.badges.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {item.badges.map((badge) => (
            <span
              key={badge.type}
              className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary"
            >
              {badge.label}
            </span>
          ))}
        </div>
      )}

      <ReactionBar item={item} onReact={onReact} />
    </div>
  );
}

function ChampionCard({
  item,
  onReact,
  clubId,
}: {
  item: ActivityFeedItem;
  onReact: (id: string, type: string) => void;
  clubId: string;
}) {
  const meta = item.metadata as
    | { title?: string; championName?: string; matchCount?: number; wins?: number }
    | null;
  return (
    <div>
      <span className="eyebrow text-gold">👑 TOURNAMENT CHAMPIONS</span>
      <div className="mt-3 flex items-center gap-3 rounded-lg border border-gold/40 bg-gold/10 px-4 py-3">
        <TrophyIcon className="size-5 text-gold" />
        <span className="font-heading text-lg font-bold text-gold">
          🏆 {meta?.championName}
        </span>
      </div>
      <p className="mt-2.5 text-sm text-muted-foreground">
        {meta?.title} · {meta?.matchCount} matches · {meta?.wins} wins
      </p>
      <Link
        href={`/clubs/${clubId}/tournaments/${item.tournament?.id ?? ""}`}
        className="mt-2 inline-flex text-sm font-medium text-primary hover:underline"
      >
        View tournament →
      </Link>
      <ReactionBar item={item} onReact={onReact} />
    </div>
  );
}

function TournamentEventCard({
  item,
  onReact,
  clubId,
}: {
  item: ActivityFeedItem;
  onReact: (id: string, type: string) => void;
  clubId: string;
}) {
  const meta = item.metadata as
    | { title?: string; entrantCount?: number; advancedCount?: number; structure?: string }
    | null;
  const isKnockout = item.type === "KNOCKOUT_STARTED";
  return (
    <div>
      <span className="eyebrow">{isKnockout ? "🔥 KNOCKOUT STAGE" : "🚀 TOURNAMENT STARTED"}</span>
      <p className="mt-2 font-heading text-lg font-bold tracking-tight">
        {isKnockout
          ? `${meta?.title ?? "Tournament"} — knockout stage is set`
          : `${meta?.title ?? "Tournament"} has started`}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        {isKnockout
          ? `${meta?.advancedCount} teams have advanced.`
          : `${meta?.entrantCount} entrants · ${(meta?.structure ?? "").toLowerCase().replace("_", " ")}`}
      </p>
      <Link
        href={`/clubs/${clubId}/tournaments/${item.tournament?.id ?? ""}`}
        className="mt-2 inline-flex text-sm font-medium text-primary hover:underline"
      >
        View tournament →
      </Link>
      <ReactionBar item={item} onReact={onReact} />
    </div>
  );
}

function MilestoneCard({
  item,
  onReact,
}: {
  item: ActivityFeedItem;
  onReact: (id: string, type: string) => void;
}) {
  const meta = item.metadata as
    | {
        milestone?: string;
        value?: number;
        memberName?: string;
        memberNames?: string[];
        tournamentTitle?: string;
      }
    | null;
  const subject =
    meta?.memberNames?.join(" & ") ?? meta?.memberName ?? "A player";

  let heading: string;
  let body: string;
  if (meta?.milestone === "MATCH_COUNT") {
    heading = `🎉 ${meta.value} Matches Played`;
    body = `${subject} has played their ${meta.value}${meta.value === 1 ? "st" : meta.value === 2 ? "nd" : meta.value === 3 ? "rd" : "th"} Hit-a-Smash match.`;
  } else if (meta?.milestone === "WIN_STREAK") {
    heading = `🔥 ${meta.value} Win Streak`;
    body = `${subject} is on a ${meta.value}-match win streak.`;
  } else if (meta?.milestone === "FIRST_TOURNAMENT_WIN") {
    heading = "🎉 First Tournament Win";
    body = `${subject} has won their first tournament${meta.tournamentTitle ? ` (${meta.tournamentTitle})` : ""}.`;
  } else if (meta?.milestone === "PARTNERSHIP_WINS") {
    heading = `🤝 ${meta.value} Wins Together`;
    body = `${subject} have reached ${meta.value} doubles wins as partners.`;
  } else {
    heading = `🤝 ${meta?.value ?? ""} Consecutive Wins Together`;
    body = `${subject} have won ${meta?.value} matches in a row as partners.`;
  }

  return (
    <div>
      <span className="eyebrow text-primary">🎉 MILESTONE</span>
      <p className="mt-2 font-heading text-lg font-bold tracking-tight">
        {heading}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
      <ReactionBar item={item} onReact={onReact} />
    </div>
  );
}

function ReactionBar({
  item,
  onReact,
}: {
  item: ActivityFeedItem;
  onReact: (id: string, type: string) => void;
}) {
  const entries = Object.entries(item.reactions) as Array<[string, number]>;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {entries.map(([type, count]) => (
        <button
          key={type}
          type="button"
          onClick={() => onReact(item.id, type)}
          title={REACTION_EMOJI[type]}
          className={
            item.myReaction === type
              ? "inline-flex items-center gap-1 rounded-full border border-primary/50 bg-primary/15 px-2 py-0.5 text-xs text-primary transition-colors"
              : "inline-flex items-center gap-1 rounded-full border border-border bg-elevated px-2 py-0.5 text-xs text-muted-foreground transition-colors hover:border-primary/40"
          }
        >
          <span aria-hidden="true">{REACTION_EMOJI[type]}</span>
          {count > 0 && <span className="tabular-nums">{count}</span>}
        </button>
      ))}
    </div>
  );
}
