import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  substituteReserve,
  revertSubstitution,
  InvalidLineupError,
  NoReserveError,
} from "@/server/tournaments/matchLineupService";
import {
  AlreadyDecidedError,
  ForbiddenError,
  MatchNotFoundError,
  TournamentNotActiveError,
} from "@/server/tournaments/matchService";

const substituteSchema = z.object({
  entrantId: z.string(),
  outMembershipId: z.string(),
});
const revertSchema = z.object({ entrantId: z.string() });

function errorResponse(err: unknown) {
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
    err instanceof AlreadyDecidedError ||
    err instanceof TournamentNotActiveError ||
    err instanceof NoReserveError
  ) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  if (err instanceof InvalidLineupError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  console.error("Failed to change substitution", err);
  return NextResponse.json({ error: "Could not change the substitution" }, { status: 500 });
}

/** Substitute the tournament's reserve for one player of a team in this match. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;
    const parsed = substituteSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const result = await substituteReserve({
      matchId,
      requestedByUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ substitution: result }, { status: 200 });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Undo the substitution for one team in this match. */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;
    const parsed = revertSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }
    const result = await revertSubstitution({
      matchId,
      requestedByUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ substitution: result }, { status: 200 });
  } catch (err) {
    return errorResponse(err);
  }
}
