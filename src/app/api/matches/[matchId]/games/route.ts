import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  HoldOverrideForbiddenError,
  MatchHeldError,
} from "@/server/clubs/matchHolds";
import {
  recordGameResult,
  MatchNotFoundError,
  NotGroupKnockoutMatchError,
  ForbiddenError,
  InvalidScoreError,
  AlreadyDecidedError,
  NoOpponentError,
  TournamentNotActiveError,
} from "@/server/tournaments/groupMatchService";

const recordGameSchema = z.object({
  scoreA: z.number().int().min(0),
  scoreB: z.number().int().min(0),
  /** Club admins only: score a match that is waiting on another of a player's. */
  overrideHold: z.boolean().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = recordGameSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await recordGameResult({
      matchId,
      userId: user.id,
      scoreA: parsed.data.scoreA,
      scoreB: parsed.data.scoreB,
      overrideHold: parsed.data.overrideHold,
    });
    return NextResponse.json(result, { status: 201 });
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
    if (err instanceof NotGroupKnockoutMatchError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof InvalidScoreError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NoOpponentError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof AlreadyDecidedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof TournamentNotActiveError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
