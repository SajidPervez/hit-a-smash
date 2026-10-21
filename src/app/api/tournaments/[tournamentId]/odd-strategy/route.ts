import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  setOddPlayerStrategy,
  TournamentNotFoundError,
  NotEnrollingError,
  ForbiddenError,
} from "@/server/tournaments/tournamentService";

const schema = z.object({ strategy: z.enum(["TRIO", "RESERVE", "WAIT"]) });

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const tournament = await setOddPlayerStrategy({
      tournamentId,
      requestedByUserId: user.id,
      strategy: parsed.data.strategy,
    });
    return NextResponse.json({ tournament }, { status: 200 });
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
    if (err instanceof NotEnrollingError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("Failed to set odd-player strategy", err);
    return NextResponse.json(
      { error: "Could not save the odd-player choice" },
      { status: 500 },
    );
  }
}
