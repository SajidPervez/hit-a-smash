import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  forfeitMatch,
  MatchNotFoundError,
  NotGroupKnockoutMatchError,
  ForbiddenError,
  AlreadyDecidedError,
  NoOpponentError,
  InvalidForfeitError,
  TournamentNotActiveError,
} from "@/server/tournaments/groupMatchService";

const forfeitSchema = z.object({
  forfeitingEntrantId: z.string(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = forfeitSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const match = await forfeitMatch({
      matchId,
      userId: user.id,
      forfeitingEntrantId: parsed.data.forfeitingEntrantId,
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
    if (err instanceof NotGroupKnockoutMatchError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof InvalidForfeitError) {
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
