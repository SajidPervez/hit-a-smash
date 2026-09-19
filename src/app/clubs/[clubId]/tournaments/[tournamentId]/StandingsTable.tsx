import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
}: {
  rows: StandingsRowProps[];
  entrantName: (entrantId: string) => string;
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
        {rows.map((r) => (
          <TableRow
            key={r.entrantId}
            className={cn(
              r.rank === 1 && r.wins > 0 && "bg-gold/5",
              r.rank === 1 && r.wins > 0 && "[&>td:first-child]:text-gold",
            )}
          >
            <TableCell
              className={cn(
                "font-mono text-sm font-bold tabular-nums",
                r.rank === 1 && r.wins > 0 ? "text-gold" : "text-muted-foreground",
              )}
            >
              {r.rank}
            </TableCell>
            <TableCell
              className={cn(
                "font-medium",
                r.rank === 1 && r.wins > 0 && "text-gold",
              )}
            >
              {entrantName(r.entrantId)}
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
        ))}
      </TableBody>
    </Table>
  );
}
