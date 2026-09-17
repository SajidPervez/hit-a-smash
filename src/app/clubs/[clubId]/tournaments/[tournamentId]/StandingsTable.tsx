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
          <TableHead>W</TableHead>
          <TableHead>L</TableHead>
          <TableHead>Ratio</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow
            key={r.entrantId}
            className={cn(r.rank === 1 && r.wins > 0 && "bg-primary/5")}
          >
            <TableCell>{r.rank}</TableCell>
            <TableCell>{entrantName(r.entrantId)}</TableCell>
            <TableCell>{r.wins}</TableCell>
            <TableCell>{r.losses}</TableCell>
            <TableCell>{r.pointRatio.toFixed(2)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
