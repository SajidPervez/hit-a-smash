import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  assignMatchCourt,
  ForbiddenError,
  CourtNotFoundError,
  MatchNotFoundError,
  MatchAlreadyDecidedError,
} from "@/server/clubs/courtService";
import { getCourtSchedule } from "@/server/clubs/courtSchedule";

const assignSchema = z.object({
  courtId: z.string().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = assignSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const match = await assignMatchCourt({
      matchId,
      requestedByUserId: user.id,
      courtId: parsed.data.courtId,
    });

    // Warn-only: tell the admin right away if this assignment puts a player in
    // two places at once or straight into another match. Never blocks.
    const tournament = await prisma.tournament.findUnique({
      where: { id: match.tournamentId },
      select: { clubId: true },
    });
    const { warnings } = tournament
      ? await getCourtSchedule(tournament.clubId)
      : { warnings: [] };
    return NextResponse.json(
      {
        match,
        warnings: warnings
          .filter((warning) => warning.matchIds.includes(match.id))
          .map((warning) => warning.message),
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MatchNotFoundError || err instanceof CourtNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof MatchAlreadyDecidedError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
