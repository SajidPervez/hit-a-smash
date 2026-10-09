import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  setTournamentStartDate,
  TournamentNotFoundError,
  ForbiddenError,
  TournamentArchivedError,
} from "@/server/tournaments/tournamentService";

const setStartDateSchema = z.object({
  /** ISO date string (YYYY-MM-DD), or null to clear the start date. */
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = setStartDateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    // A bare date is stored as UTC midnight so the displayed day never
    // drifts with the server's timezone.
    const startsAt =
      parsed.data.startsAt === null
        ? null
        : new Date(`${parsed.data.startsAt}T00:00:00.000Z`);
    if (startsAt && Number.isNaN(startsAt.getTime())) {
      return NextResponse.json(
        { error: "That start date isn't a valid date" },
        { status: 400 },
      );
    }

    const tournament = await setTournamentStartDate({
      tournamentId,
      requestedByUserId: user.id,
      startsAt,
      origin: new URL(request.url).origin,
    });
    return NextResponse.json({ tournament }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (
      err instanceof TournamentNotFoundError ||
      err instanceof TournamentArchivedError
    ) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
}
