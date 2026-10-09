import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { ActivitySummary } from "@/server/activity/activityService";

export default function ActivityHomeSummary({
  clubId,
  summary,
}: {
  clubId: string;
  summary: ActivitySummary;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <span className="eyebrow">CLUB ACTIVITY</span>
        {summary.hasFreshActivity && (
          <span className="font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-primary">
            ✨ {summary.newCount} NEW
          </span>
        )}
      </CardHeader>
      <CardContent>
        {summary.hasFreshActivity ? (
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p>{summary.newCount} update{summary.newCount === 1 ? "" : "s"} since your last visit</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {summary.matchResults > 0 && <span>🏸 {summary.matchResults} match result{summary.matchResults === 1 ? "" : "s"}</span>}
              {summary.tournamentUpdates > 0 && <span>🏆 {summary.tournamentUpdates} tournament update{summary.tournamentUpdates === 1 ? "" : "s"}</span>}
              {summary.milestones > 0 && <span>🤝 {summary.milestones} milestone{summary.milestones === 1 ? "" : "s"}</span>}
              {summary.skillChanges > 0 && <span>🎯 {summary.skillChanges} skill update{summary.skillChanges === 1 ? "" : "s"}</span>}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">You&apos;re all caught up with your club.</p>
        )}
        <Link
          href={`/clubs/${clubId}/activity`}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          View activity
          <ArrowRightIcon className="size-4" />
        </Link>
      </CardContent>
    </Card>
  );
}
