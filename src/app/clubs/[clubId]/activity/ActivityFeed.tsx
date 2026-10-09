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
}: {
  initialItems: ActivityFeedItem[];
  initialCursor: string | null;
  clubId: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const freshItems = items.filter((item) => item.freshness !== "SEEN");
  const seenItems = items.filter((item) => item.freshness === "SEEN");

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

      {freshItems.length > 0 && (
        <>
          <ActivityDigest items={freshItems} />
          <div className="flex items-center gap-3 px-1">
            <span className="eyebrow text-primary">SINCE YOUR LAST VISIT</span>
            <span className="text-sm text-muted-foreground">
              {freshItems.length} new update{freshItems.length === 1 ? "" : "s"}
            </span>
          </div>
          {freshItems.map((item) => (
            <ActivityCard key={item.id} item={item} onReact={react} clubId={clubId} />
          ))}
          {seenItems.length > 0 && (
            <div className="flex items-center gap-3 py-2 text-sm text-muted-foreground" aria-label="You are all caught up">
              <span className="h-px flex-1 bg-border" />
              <span>✓ You&apos;re all caught up</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          )}
        </>
      )}

      {seenItems.length > 0 && (
        <>
          {freshItems.length > 0 && <span className="eyebrow px-1">EARLIER</span>}
          {seenItems.map((item) => (
            <ActivityCard key={item.id} item={item} onReact={react} clubId={clubId} />
          ))}
        </>
      )}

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

function ActivityDigest({ items }: { items: ActivityFeedItem[] }) {
  const count = (type: string) => items.filter((item) => item.type === type).length;
  const matchResults = count("MATCH_COMPLETED");
  const tournamentUpdates =
    count("TOURNAMENT_STARTED") +
    count("KNOCKOUT_STARTED") +
    count("TOURNAMENT_COMPLETED");
  const milestones = count("PLAYER_MILESTONE") + count("PARTNERSHIP_MILESTONE");
  const skillChanges = count("SKILL_CHANGED");

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardContent className="pt-5">
        <span className="eyebrow text-primary">WHILE YOU WERE AWAY</span>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
          {matchResults > 0 && <span>🏸 {matchResults} match result{matchResults === 1 ? "" : "s"}</span>}
          {tournamentUpdates > 0 && <span>🏆 {tournamentUpdates} tournament update{tournamentUpdates === 1 ? "" : "s"}</span>}
          {milestones > 0 && <span>🎉 {milestones} milestone{milestones === 1 ? "" : "s"}</span>}
          {skillChanges > 0 && <span>🎯 {skillChanges} skill update{skillChanges === 1 ? "" : "s"}</span>}
        </div>
      </CardContent>
    </Card>
  );
}

function ActivityCard({
  item,
  onReact,
  clubId,
}: {
  item: ActivityFeedItem;
  onReact: (id: string, type: string) => void;
  clubId: string;
}) {
  return (
    <Card className={item.type === "TOURNAMENT_COMPLETED" ? "border-gold/40" : undefined}>
      <CardContent className="pt-5">
        <div className="mb-2 flex items-center justify-between gap-3">
          {item.freshness !== "SEEN" ? (
            <span className={item.freshness === "NEW" ? "eyebrow text-primary" : "eyebrow text-gold"}>
              {item.freshness === "NEW" ? "● NEW" : "↻ UPDATED"}
            </span>
          ) : <span />}
        </div>
        {item.type === "MATCH_COMPLETED" ? (
          <MatchCard item={item} onReact={onReact} clubId={clubId} />
        ) : item.type === "TOURNAMENT_COMPLETED" ? (
          <ChampionCard item={item} onReact={onReact} clubId={clubId} />
        ) : item.type === "TOURNAMENT_STARTED" || item.type === "KNOCKOUT_STARTED" ? (
          <TournamentEventCard item={item} onReact={onReact} clubId={clubId} />
        ) : item.type === "PLAYER_MILESTONE" || item.type === "PARTNERSHIP_MILESTONE" ? (
          <MilestoneCard item={item} onReact={onReact} />
        ) : item.type === "SKILL_CHANGED" ? (
          <SkillChangeCard item={item} />
        ) : null}
        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
          <span>{relativeTime(item.createdAt.toISOString())}</span>
          {item.freshness === "UPDATED" && item.lastMeaningfulUpdateAt && (
            <span>Updated {relativeTime(item.lastMeaningfulUpdateAt.toISOString())}</span>
          )}
        </div>
      </CardContent>
    </Card>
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
    body = `${subject} has played their ${meta.value}${meta.value === 1 ? "st" : meta.value === 2 ? "nd" : meta.value === 3 ? "rd" : "th"} Hit a smash match.`;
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

/**
 * "Bella's club skill changed from 4 to 5." — attributed to the actor only
 * for explicit adjustments (admin or the player themselves). Rating-driven
 * recalculations never name a rater: who rated whom is private.
 */
function SkillChangeCard({ item }: { item: ActivityFeedItem }) {
  const meta = item.metadata as
    | {
        memberName?: string;
        previousSkill?: number | null;
        newSkill?: number;
        source?: string;
        actorName?: string;
      }
    | null;
  const memberName = meta?.memberName ?? "A player";
  const previous = meta?.previousSkill ?? null;
  const next = meta?.newSkill;

  const sourceLine =
    meta?.source === "ADMIN_ADJUSTMENT" && meta.actorName
      ? `Adjusted by ${meta.actorName}.`
      : meta?.source === "SELF_ADJUSTMENT"
        ? `Updated by ${memberName}.`
        : "Updated from member ratings.";

  return (
    <div>
      <span className="eyebrow text-primary">🎯 CLUB SKILL</span>
      <p className="mt-2 font-heading text-lg font-bold tracking-tight">
        {memberName}&apos;s club skill changed from {previous ?? "—"} to {next}.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{sourceLine}</p>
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
