import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  getClubActivity,
  getViewerMembershipId,
} from "@/server/activity/activityService";

/** Club activity feed: newest events for the selected club, cursor-paginated.
 * Query params: cursor (opaque), limit (default 20, max 50). */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;

    const membershipId = await getViewerMembershipId(user.id, clubId);
    if (!membershipId) {
      return NextResponse.json(
        { error: "Not a member of this club" },
        { status: 403 },
      );
    }

    const requestUrl = new URL(request.url);
    const cursor = requestUrl.searchParams.get("cursor");
    const limitRaw = requestUrl.searchParams.get("limit");
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const freshOnly = requestUrl.searchParams.get("freshOnly") === "true";

    const page = await getClubActivity(clubId, {
      viewerMembershipId: membershipId,
      cursor,
      limit,
      freshOnly,
    });
    return NextResponse.json(page, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }
}
