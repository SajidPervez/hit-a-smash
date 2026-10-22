import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * Read-only view of the draft draw an admin published while the tournament is
 * still enrolling. Names only — no skill scores. It is explicitly not final:
 * the admin can still change it before generating the real schedule.
 */
export default function DraftDrawCard({
  groups,
  reserveName,
  publishedAt,
  currentMembershipId,
  isTrio,
}: {
  groups: { membershipId: string; name: string }[][];
  reserveName: string | null;
  publishedAt: Date;
  currentMembershipId: string | null;
  isTrio: boolean;
}) {
  return (
    <Card id="draft-draw">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="eyebrow">DRAFT DRAW</span>
          <Badge variant="outline">Not final</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm leading-relaxed text-muted-foreground">
          This is the proposed draw. The organiser may still change it before
          the schedule is generated.
        </p>
        <ul className="flex flex-col gap-2">
          {groups.map((group, index) => {
            const mine = group.some((m) => m.membershipId === currentMembershipId);
            return (
              <li
                key={index}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-elevated p-3 text-sm",
                  mine && "border-primary/50",
                )}
              >
                <span className="font-mono text-[0.75rem] font-bold tracking-[0.06em]">
                  {isTrio && group.length === 3 ? "TRIO" : `TEAM ${index + 1}`}
                </span>
                <span className="font-medium">
                  {group.map((m) => m.name).join(" & ")}
                  {mine && (
                    <span className="ml-2 font-normal text-primary">(you)</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        {reserveName && (
          <p className="rounded-lg border border-border bg-elevated p-3 text-sm">
            <span className="font-medium">Reserve:</span> {reserveName} sits out
            and is not on a team.
          </p>
        )}
        <p className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
          Updated{" "}
          {new Intl.DateTimeFormat("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            // Rendered on the server, so pin the zone and say which it is.
            timeZone: "UTC",
            timeZoneName: "short",
          }).format(publishedAt)}
        </p>
      </CardContent>
    </Card>
  );
}
