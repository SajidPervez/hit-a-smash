import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import EntrantBadge from "@/components/EntrantBadge";
import type { EntrantBadge as EntrantBadgeType } from "@/lib/entrantColors";
import { cn } from "@/lib/utils";

type StandingsRowProps = {
  entrantId: string;
  rank: number;
  wins: number;
  losses: number;
  pointRatio: number;
  pointsWon: number;
  pointsLost: number;
  /** How far the entrant got in the knockout ("Champion", "Runner-up", ...). */
  placement?: string | null;
};

export default function StandingsTable({
  rows,
  entrantName,
  badgeByEntrant,
  advanceCount,
}: {
  rows: StandingsRowProps[];
  entrantName: (entrantId: string) => string;
  badgeByEntrant?: (entrantId: string) => EntrantBadgeType | undefined;
  /** Draws a dashed line under this many top places: who is going through. */
  advanceCount?: number | null;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No group results yet.</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>#</TableHead>
          <TableHead>Entrant</TableHead>
          <TableHead className="text-right">P</TableHead>
          <TableHead className="text-right">W</TableHead>
          <TableHead className="text-right">L</TableHead>
          <TableHead className="text-right">Pts</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const badge = badgeByEntrant?.(r.entrantId);
          const isGold = r.rank === 1 && r.wins > 0;
          const lastToAdvance =
            advanceCount != null && advanceCount < rows.length && r.rank === advanceCount;
          return (
            <TableRow
              key={r.entrantId}
              className={cn(lastToAdvance && "border-b-2 border-dashed border-primary/40")}
            >
              <TableCell
                className={cn(
                  "font-mono text-sm font-bold tabular-nums",
                  isGold ? "text-gold" : "text-muted-foreground",
                )}
              >
                {r.rank}
              </TableCell>
              <TableCell className="font-medium">
                <span className="flex items-center gap-2">
                  {badge && <EntrantBadge badge={badge} />}
                  <span
                    className={cn("min-w-0 truncate", isGold && "text-gold")}
                    title={entrantName(r.entrantId)}
                  >
                    {entrantName(r.entrantId)}
                  </span>
                  {r.placement && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-[0.08em]",
                        r.placement === "Champion"
                          ? "border-gold/40 bg-gold/10 text-gold"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      {r.placement}
                    </span>
                  )}
                </span>
              </TableCell>
              <TableCell
                className="text-right font-mono tabular-nums text-muted-foreground"
                title="Matches played"
              >
                {r.wins + r.losses}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {r.wins}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                {r.losses}
              </TableCell>
              <TableCell
                className="text-right font-mono tabular-nums"
                title={`Point ratio ${r.pointRatio.toFixed(2)}`}
              >
                {r.pointsWon}–{r.pointsLost}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
