import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getClubDetail } from "@/server/clubs/clubService";
import { getClubLeaderboard } from "@/server/leaderboard/leaderboardService";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import ColorChip from "@/components/ColorChip";
import { membershipColor } from "@/lib/entrantColors";
import { cn } from "@/lib/utils";

export default async function LeaderboardPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const club = await getClubDetail(clubId);
  if (!club) notFound();

  const isMember = club.memberships.some(
    (m) => m.userId === user.id && m.status !== "REMOVED",
  );
  if (!isMember) notFound();

  const rows = await getClubLeaderboard(clubId);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Link
        href={`/clubs/${clubId}`}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" />
        Back to club
      </Link>

      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <span className="eyebrow text-primary">
            ALL-TIME · {club.name}
          </span>
          <CardTitle as="h1" className="text-2xl">
            Leaderboard
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6">
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No matches played yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead className="text-right">W</TableHead>
                  <TableHead className="text-right">L</TableHead>
                  <TableHead className="text-right">Win%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => {
                  const isGold = i === 0 && r.wins > 0;
                  return (
                    <TableRow key={r.membershipId}>
                      <TableCell
                        className={cn(
                          "font-mono text-sm font-bold tabular-nums",
                          isGold ? "text-gold" : "text-muted-foreground",
                        )}
                      >
                        {i + 1}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "font-medium",
                          isGold && "text-gold",
                          !isGold && i > 0 && "text-foreground/85",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <ColorChip color={membershipColor(r.membershipId)} />
                          <span className="truncate">{r.name}</span>
                        </span>
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {r.wins}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums text-muted-foreground">
                        {r.losses}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        {r.winPct === null ? "—" : `${r.winPct}%`}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
