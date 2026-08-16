import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  removeMember,
  ForbiddenError,
  MembershipNotFoundError,
  CannotRemoveAdminError,
} from "@/server/membership/membershipService";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ clubId: string; membershipId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId, membershipId } = await params;

    const membership = await removeMember({
      clubId,
      membershipId,
      requestedByUserId: user.id,
    });
    return NextResponse.json({ membership }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MembershipNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof CannotRemoveAdminError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
