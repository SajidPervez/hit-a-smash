import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  moveMatchInQueue,
  ForbiddenError,
  MatchNotFoundError,
  MatchAlreadyDecidedError,
  MatchNotOnCourtError,
  MoveDoubleBookedError,
} from "@/server/clubs/courtService";

const moveSchema = z.object({ move: z.enum(["up", "down", "next"]) });

/** Move a match within its court's queue. Club admins only. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = moveSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const match = await moveMatchInQueue({
      matchId,
      requestedByUserId: user.id,
      move: parsed.data.move,
    });
    return NextResponse.json({ match: { id: match.id, playRank: match.playRank } });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MatchNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (
      err instanceof MatchAlreadyDecidedError ||
      err instanceof MatchNotOnCourtError ||
      err instanceof MoveDoubleBookedError
    ) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
