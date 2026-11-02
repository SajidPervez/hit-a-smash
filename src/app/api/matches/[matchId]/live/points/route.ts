import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  HoldOverrideForbiddenError,
  MatchHeldError,
} from "@/server/clubs/matchHolds";
import {
  awardPoint,
  MatchNotFoundError,
  ForbiddenError,
  NoOpponentError,
  AlreadyDecidedError,
  TournamentNotActiveError,
  NotSingleEliminationMatchError,
} from "@/server/tournaments/liveScoreService";

const awardPointSchema = z.object({
  side: z.enum(["A", "B"]),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = awardPointSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const live = await awardPoint({
      matchId,
      userId: user.id,
      side: parsed.data.side,
    });
    return NextResponse.json({ live }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof HoldOverrideForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MatchHeldError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof MatchNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof NotSingleEliminationMatchError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (
      err instanceof NoOpponentError ||
      err instanceof AlreadyDecidedError ||
      err instanceof TournamentNotActiveError
    ) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
