import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  regenerateInviteCode,
  ForbiddenError,
} from "@/server/clubs/clubService";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;

    const club = await regenerateInviteCode({
      clubId,
      requestedByUserId: user.id,
    });
    return NextResponse.json({ club }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}
