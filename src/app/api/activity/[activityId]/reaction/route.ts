import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  getViewerMembershipId,
  toggleActivityReaction,
  removeActivityReaction,
  ActivityNotFoundError,
} from "@/server/activity/activityService";

const reactionSchema = z.object({
  type: z.enum(["FIRE", "CLAP", "WOW", "STRONG", "HEART"]),
});

/** Toggles the viewer's reaction on an activity: sets it, changes it, or
 * removes it when the same reaction is sent again. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ activityId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { activityId } = await params;

    const parsed = reactionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const activity = await prisma.activityEvent.findUnique({
      where: { id: activityId },
      select: { clubId: true },
    });
    if (!activity) {
      return NextResponse.json({ error: "Activity not found" }, { status: 404 });
    }

    const membershipId = await getViewerMembershipId(user.id, activity.clubId);
    if (!membershipId) {
      return NextResponse.json(
        { error: "Only members of this club can react" },
        { status: 403 },
      );
    }

    const { myReaction } = await toggleActivityReaction({
      activityId,
      membershipId,
      type: parsed.data.type,
    });
    return NextResponse.json({ myReaction }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ActivityNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
}

/** Explicit remove endpoint for clients that do not use the toggle gesture. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ activityId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { activityId } = await params;
    const activity = await prisma.activityEvent.findUnique({
      where: { id: activityId },
      select: { clubId: true },
    });
    if (!activity) {
      return NextResponse.json({ error: "Activity not found" }, { status: 404 });
    }
    const membershipId = await getViewerMembershipId(user.id, activity.clubId);
    if (!membershipId) {
      return NextResponse.json(
        { error: "Only members of this club can react" },
        { status: 403 },
      );
    }
    await removeActivityReaction({ activityId, membershipId });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }
}
