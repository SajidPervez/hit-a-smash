import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  reshufflePairing,
  TournamentNotFoundError,
  NotEnrollingError,
  NotEnoughEnrolledError,
  OddPlayerStrategyRequiredError,
  WaitingForEvenPlayersError,
  ForbiddenError,
} from "@/server/tournaments/tournamentService";
import {
  InvalidGroupingError,
  InvalidTeamSizeError,
  OddPlayerCountError,
} from "@/server/tournaments/pairingEngine";
import { InvalidPairingInputError } from "@/server/tournaments/balancedPairing";

const reshuffleSchema = z.object({
  groups: z.array(z.array(z.string())),
  lockedPairs: z.array(z.array(z.string())).optional(),
  seed: z.number().int().nonnegative(),
  refill: z.number().int().nonnegative().optional(),
  shownKeys: z.array(z.string()).optional(),
  allowLessBalanced: z.boolean().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = reshuffleSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const result = await reshufflePairing({
      tournamentId,
      requestedByUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json(result, { status: 200 });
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
    if (
      err instanceof NotEnrollingError ||
      err instanceof OddPlayerStrategyRequiredError ||
      err instanceof WaitingForEvenPlayersError
    ) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (
      err instanceof NotEnoughEnrolledError ||
      err instanceof InvalidGroupingError ||
      err instanceof InvalidTeamSizeError ||
      err instanceof OddPlayerCountError ||
      err instanceof InvalidPairingInputError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Failed to reshuffle pairing", err);
    return NextResponse.json({ error: "Could not reshuffle" }, { status: 500 });
  }
}
