import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  requireActiveClubMembership,
  NotAMemberError,
} from "@/server/membership/membershipService";
import {
  addCourt,
  listCourts,
  ForbiddenError,
  CourtLabelTakenError,
  InvalidCourtLabelError,
} from "@/server/clubs/courtService";

const addCourtSchema = z.object({
  label: z.string().max(40).optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;
    await requireActiveClubMembership({ userId: user.id, clubId });
    const courts = await listCourts(clubId);
    return NextResponse.json({ courts }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotAMemberError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;

    const parsed = addCourtSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const court = await addCourt({
      clubId,
      requestedByUserId: user.id,
      label: parsed.data.label,
    });
    return NextResponse.json({ court }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof InvalidCourtLabelError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof CourtLabelTakenError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
