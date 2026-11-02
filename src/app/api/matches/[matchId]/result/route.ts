import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  HoldOverrideForbiddenError,
  MatchHeldError,
} from "@/server/clubs/matchHolds";
import {
  recordMatchResult,
  correctMatchResult,
  MatchNotFoundError,
  ForbiddenError,
  InvalidScoreError,
  AlreadyDecidedError,
  NotDecidedYetError,
  CorrectionBlockedError,
  TournamentNotActiveError,
  NotSingleEliminationMatchError,
} from "@/server/tournaments/matchService";

const recordResultSchema = z.object({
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

    const parsed = recordResultSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const match = await recordMatchResult({
      matchId,
      userId: user.id,
      scoreA: parsed.data.scoreA,
      scoreB: parsed.data.scoreB,
      overrideHold: parsed.data.overrideHold,
    });
    return NextResponse.json({ match }, { status: 200 });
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
    if (err instanceof InvalidScoreError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NotSingleEliminationMatchError) {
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

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = recordResultSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const match = await correctMatchResult({
      matchId,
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
    if (err instanceof InvalidScoreError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NotSingleEliminationMatchError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NotDecidedYetError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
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
