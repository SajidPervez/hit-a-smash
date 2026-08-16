import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import { deleteClub, ForbiddenError } from "@/server/clubs/clubService";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;

    const result = await deleteClub({
      clubId,
      requestedByUserId: user.id,
    });
    return NextResponse.json(result, { status: 200 });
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
