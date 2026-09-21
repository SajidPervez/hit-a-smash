import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  getViewerMembershipId,
  markClubActivitySeen,
} from "@/server/activity/activityService";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;
    const membershipId = await getViewerMembershipId(user.id, clubId);
    if (!membershipId) {
      return NextResponse.json({ error: "Not a member of this club" }, { status: 403 });
    }

    await markClubActivitySeen(membershipId);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }
}
