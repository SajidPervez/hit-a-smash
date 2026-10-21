import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  previewPairing,
  finalizeTournament,
  OddPlayerStrategyRequiredError,
  WaitingForEvenPlayersError,
  TournamentNotFoundError,
  NotEnrollingError,
  NotEnoughEnrolledError,
  ForbiddenError,
  KnockoutCutoffTooLargeError,
} from "@/server/tournaments/tournamentService";
import {
  InvalidTeamSizeError,
  InvalidGroupingError,
  OddPlayerCountError,
} from "@/server/tournaments/pairingEngine";
import { InvalidPairingInputError } from "@/server/tournaments/balancedPairing";

const finalizeSchema = z.object({
  groups: z.array(z.array(z.string())).optional(),
});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const preview = await previewPairing({
      tournamentId,
      requestedByUserId: user.id,
    });
    return NextResponse.json(preview, { status: 200 });
  } catch (err) {
    return handleFinalizeError(err);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = finalizeSchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const tournament = await finalizeTournament({
      tournamentId,
      requestedByUserId: user.id,
      groups: parsed.data.groups,
    });
    return NextResponse.json({ tournament }, { status: 200 });
  } catch (err) {
    return handleFinalizeError(err);
  }
}

function handleFinalizeError(err: unknown) {
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: err.message }, { status: 401 });
  }
  if (err instanceof ForbiddenError) {
    return NextResponse.json({ error: err.message }, { status: 403 });
  }
  if (err instanceof TournamentNotFoundError) {
    return NextResponse.json({ error: err.message }, { status: 404 });
  }
  if (err instanceof NotEnrollingError) {
    return NextResponse.json({ error: err.message }, { status: 409 });
  }
  if (err instanceof OddPlayerStrategyRequiredError) {
    return NextResponse.json(
      {
        error: err.message,
        code: "ODD_STRATEGY_REQUIRED",
        playerCount: err.playerCount,
      },
      { status: 409 },
    );
  }
  if (err instanceof WaitingForEvenPlayersError) {
    return NextResponse.json(
      {
        error: err.message,
        code: "WAITING_FOR_EVEN_PLAYERS",
        playerCount: err.playerCount,
      },
      { status: 409 },
    );
  }
  if (err instanceof NotEnoughEnrolledError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  if (
    err instanceof OddPlayerCountError ||
    err instanceof InvalidPairingInputError
  ) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof InvalidTeamSizeError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof InvalidGroupingError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  if (err instanceof KnockoutCutoffTooLargeError) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  console.error("Failed to finalize tournament", err);
  return NextResponse.json(
    { error: "Could not finalize tournament" },
    { status: 500 },
  );
}
