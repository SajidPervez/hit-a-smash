import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  assignMatchCourt,
  ForbiddenError,
  CourtNotFoundError,
  CourtInUseError,
  MatchNotFoundError,
  MatchAlreadyDecidedError,
} from "@/server/clubs/courtService";

const assignSchema = z.object({
  courtId: z.string().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = assignSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const match = await assignMatchCourt({
      matchId,
      requestedByUserId: user.id,
      courtId: parsed.data.courtId,
    });
    return NextResponse.json({ match }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MatchNotFoundError || err instanceof CourtNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof MatchAlreadyDecidedError || err instanceof CourtInUseError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
