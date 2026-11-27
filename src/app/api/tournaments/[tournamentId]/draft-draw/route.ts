import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  publishDraftDraw,
  unpublishDraftDraw,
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

const publishSchema = z.object({
  groups: z.array(z.array(z.string())),
});

type RouteContext = { params: Promise<{ tournamentId: string }> };

function errorResponse(err: unknown, action: string) {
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
    err instanceof OddPlayerCountError
  ) {
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
  console.error("Failed to %s draft draw", action, err);
  return NextResponse.json(
    { error: `Could not ${action} the draft draw` },
    { status: 500 },
  );
}

/** Admin publishes the pairing on their finalize screen as a draft for members. */
export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = publishSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const tournament = await publishDraftDraw({
      tournamentId,
      requestedByUserId: user.id,
      groups: parsed.data.groups,
    });
    return NextResponse.json(
      { publishedAt: tournament.draftDrawPublishedAt },
      { status: 200 },
    );
  } catch (err) {
    return errorResponse(err, "publish");
  }
}

/** Admin withdraws the draft draw. */
export async function DELETE(request: Request, { params }: RouteContext) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    await unpublishDraftDraw({ tournamentId, requestedByUserId: user.id });
    return NextResponse.json({ publishedAt: null }, { status: 200 });
  } catch (err) {
    return errorResponse(err, "withdraw");
  }
}
