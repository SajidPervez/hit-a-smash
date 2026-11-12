"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import ColorChip from "@/components/ColorChip";
import { membershipColor } from "@/lib/entrantColors";
import { cn } from "@/lib/utils";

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

const FORMAT_ORDER: Format[] = ["SINGLES", "DOUBLES", "TEAM"];

const PAGE_SIZE = 10;

export default function LeaderboardPreview({
  clubName,
  rowsByFormat,
}: {
  clubName: string;
  rowsByFormat: Record<Format, Row[]>;
}) {
  // Default to the first format that actually has records, so the card's first
  // impression is data rather than an empty state; fall back to SINGLES when
  // the club has no scores at all.
  const [format, setFormat] = useState<Format>(
    () => FORMAT_ORDER.find((f) => rowsByFormat[f].length > 0) ?? "SINGLES",
  );
  const [page, setPage] = useState(0);
  const allRows = rowsByFormat[format];
  const pageCount = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const offset = currentPage * PAGE_SIZE;
  const rows = allRows.slice(offset, offset + PAGE_SIZE);

  return (
    <Card>
      <CardHeader className="flex-row items-baseline justify-between gap-2 space-y-0">
        <span className="eyebrow">ALL-TIME · {clubName}</span>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(FORMAT_LABELS) as Format[]).map((f) => (
            <Button
              key={f}
              type="button"
              size="sm"
              variant={format === f ? "default" : "outline"}
              onClick={() => {
                setFormat(f);
                setPage(0);
              }}
              className="min-h-11 md:min-h-8"
            >
              {FORMAT_LABELS[f]}
            </Button>
          ))}
        </div>

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-1 py-8 text-center">
            <p className="font-heading text-base font-semibold">
              No {FORMAT_LABELS[format].toLowerCase()} records yet
            </p>
            <p className="text-sm text-muted-foreground">
              Leaderboard stats appear after scores are recorded
            </p>
            <Button
              size="sm"
              className="mt-2 min-h-11 md:min-h-8"
              nativeButton={false}
              render={<Link href="/matches" />}
            >
              Record a match
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">#</TableHead>
                <TableHead>Member</TableHead>
                <TableHead className="text-right">W</TableHead>
                <TableHead className="text-right">L</TableHead>
                <TableHead className="text-right">Win%</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => {
                const index = offset + i;
                return (
                <TableRow key={row.membershipId}>
                  <TableCell
                    className={cn(
                      "font-mono text-sm font-bold tabular-nums",
                      index === 0 ? "text-gold" : "text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "font-medium",
                      index === 0 && "text-gold",
                      index === 1 && "text-foreground",
                      index > 1 && "text-foreground/80",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <ColorChip color={membershipColor(row.membershipId)} />
                      <span className="truncate">{row.name}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {row.wins}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                    {row.losses}
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {row.winPct === null ? "—" : `${row.winPct}%`}
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {pageCount > 1 && (
          <nav
            aria-label="Leaderboard pages"
            className="flex items-center justify-between gap-2"
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 md:min-h-8"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              <ArrowLeftIcon data-icon="inline-start" />
              Previous
            </Button>
            <span
              aria-live="polite"
              className="font-mono text-xs text-muted-foreground tabular-nums"
            >
              {offset + 1}–{offset + rows.length} OF {allRows.length}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 md:min-h-8"
              disabled={currentPage >= pageCount - 1}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
              <ArrowRightIcon data-icon="inline-end" />
            </Button>
          </nav>
        )}
      </CardContent>
    </Card>
  );
}
