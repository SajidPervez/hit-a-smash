import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  leaveClub,
  NotAMemberError,
  CannotRemoveAdminError,
} from "@/server/membership/membershipService";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;

    const membership = await leaveClub({ userId: user.id, clubId });
    return NextResponse.json({ membership }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotAMemberError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof CannotRemoveAdminError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
