import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import {
  getClubActivity,
  getViewerMembershipId,
  markClubActivitySeen,
} from "@/server/activity/activityService";
import ActivityFeed from "@/app/clubs/[clubId]/activity/ActivityFeed";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default async function ActivityPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId } = await params;
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const membershipId = await getViewerMembershipId(user.id, clubId);
  if (!membershipId) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            You are not a member of this club.
          </CardContent>
        </Card>
      </main>
    );
  }

  // Note: no ensureActiveClub here — visiting a club must never silently
  // rewrite the user's default club (see tournaments/page.tsx).
  const page = await getClubActivity(clubId, {
    viewerMembershipId: membershipId,
    limit: 20,
  });
  // Read the page before advancing the cursor so the current response can
  // still render its NEW / UPDATED states.
  await markClubActivitySeen(membershipId);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <span className="eyebrow text-primary">CLUB ACTIVITY</span>
          </CardHeader>
        </Card>
        <ActivityFeed
          initialItems={page.items}
          initialCursor={page.nextCursor}
          clubId={clubId}
        />
      </div>
    </main>
  );
}
