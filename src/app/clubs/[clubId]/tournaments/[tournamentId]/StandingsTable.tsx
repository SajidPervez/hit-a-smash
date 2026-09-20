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
};

export default function StandingsTable({
  rows,
  entrantName,
  badgeByEntrant,
}: {
  rows: StandingsRowProps[];
  entrantName: (entrantId: string) => string;
  badgeByEntrant?: (entrantId: string) => EntrantBadgeType | undefined;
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
          <TableHead className="text-right">W</TableHead>
          <TableHead className="text-right">L</TableHead>
          <TableHead className="text-right">Ratio</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const badge = badgeByEntrant?.(r.entrantId);
          return (
            <TableRow key={r.entrantId}>
              <TableCell
                className={cn(
                  "font-mono text-sm font-bold tabular-nums",
                  r.rank === 1 && r.wins > 0 ? "text-gold" : "text-muted-foreground",
                )}
              >
                {r.rank}
              </TableCell>
              <TableCell className="font-medium">
                <span className="flex items-center gap-2">
                  {badge && <EntrantBadge badge={badge} />}
                  <span
                    className={cn(
                      "min-w-0 truncate",
                      r.rank === 1 && r.wins > 0 && "text-gold",
                    )}
                    title={entrantName(r.entrantId)}
                  >
                    {entrantName(r.entrantId)}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {r.wins}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                {r.losses}
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {r.pointRatio.toFixed(2)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
