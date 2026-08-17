import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  enrollMember,
  listEnrollments,
  TournamentNotFoundError,
  NotEnrollingError,
  NotActiveMemberError,
  ForbiddenError,
  AlreadyEnrolledError,
} from "@/server/tournaments/enrollmentService";

const enrollSchema = z.object({
  membershipId: z.string().optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    await requireUser(request);
    const { tournamentId } = await params;

    const enrollments = await listEnrollments(tournamentId);
    return NextResponse.json({ enrollments }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = enrollSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const enrollment = await enrollMember({
      tournamentId,
      requestedByUserId: user.id,
      targetMembershipId: parsed.data.membershipId,
    });
    return NextResponse.json({ enrollment }, { status: 201 });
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
    if (err instanceof NotActiveMemberError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NotEnrollingError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof AlreadyEnrolledError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
