import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  unenrollMember,
  TournamentNotFoundError,
  NotEnrollingError,
  ForbiddenError,
  NotEnrolledError,
} from "@/server/tournaments/enrollmentService";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string; membershipId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId, membershipId } = await params;

    await unenrollMember({
      tournamentId,
      requestedByUserId: user.id,
      targetMembershipId: membershipId,
    });
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof TournamentNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof NotEnrolledError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof NotEnrollingError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
