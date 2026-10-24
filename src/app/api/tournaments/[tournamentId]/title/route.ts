import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  renameTournament,
  TournamentNotFoundError,
  ForbiddenError,
  InvalidTournamentTitleError,
} from "@/server/tournaments/tournamentService";

// The service enforces the real limit; this just keeps absurd bodies out.
const titleSchema = z.object({ title: z.string().max(500) });

/** Rename a tournament at any stage. Club admins only. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = titleSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const tournament = await renameTournament({
      tournamentId,
      requestedByUserId: user.id,
      title: parsed.data.title,
    });
    return NextResponse.json({
      tournament: { id: tournament.id, title: tournament.title },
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
    if (err instanceof InvalidTournamentTitleError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
