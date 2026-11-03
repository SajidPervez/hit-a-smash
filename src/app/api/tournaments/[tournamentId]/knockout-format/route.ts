import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  setKnockoutBestOf3,
  TournamentNotFoundError,
  ForbiddenError,
  InvalidMatchFormatError,
  KnockoutFormatLockedError,
} from "@/server/tournaments/tournamentService";

const knockoutFormatSchema = z.object({ knockoutBestOf3: z.boolean() });

/**
 * Switch the knockout stage between best of 3 and a single game, even while
 * the tournament is running, until a knockout game is scored. Club admins only.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = knockoutFormatSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const tournament = await setKnockoutBestOf3({
      tournamentId,
      requestedByUserId: user.id,
      knockoutBestOf3: parsed.data.knockoutBestOf3,
    });
    return NextResponse.json({
      tournament: { id: tournament.id, knockoutBestOf3: tournament.knockoutBestOf3 },
    });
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
    if (err instanceof KnockoutFormatLockedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof InvalidMatchFormatError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
