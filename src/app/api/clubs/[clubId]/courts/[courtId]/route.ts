import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  removeCourt,
  ForbiddenError,
  CourtNotFoundError,
} from "@/server/clubs/courtService";

export async function DELETE(
  request: Request,
  {
    params,
  }: { params: Promise<{ clubId: string; courtId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId, courtId } = await params;

    await removeCourt({ clubId, requestedByUserId: user.id, courtId });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof CourtNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
}
