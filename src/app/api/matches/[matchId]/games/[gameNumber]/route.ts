import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  correctGameResult,
  MatchNotFoundError,
  NotGroupKnockoutMatchError,
  GameNotFoundError,
  ForbiddenError,
  InvalidScoreError,
  CorrectionBlockedError,
  TournamentNotActiveError,
} from "@/server/tournaments/groupMatchService";

const correctGameSchema = z.object({
  scoreA: z.number().int().min(0),
  scoreB: z.number().int().min(0),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ matchId: string; gameNumber: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId, gameNumber } = await params;

    const parsed = correctGameSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const match = await correctGameResult({
      matchId,
      gameNumber: Number(gameNumber),
      userId: user.id,
      scoreA: parsed.data.scoreA,
      scoreB: parsed.data.scoreB,
    });
    return NextResponse.json({ match }, { status: 200 });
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
    if (err instanceof GameNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof NotGroupKnockoutMatchError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof InvalidScoreError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof CorrectionBlockedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof TournamentNotActiveError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
