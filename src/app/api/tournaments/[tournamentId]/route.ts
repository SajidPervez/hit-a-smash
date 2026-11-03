import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  updateTournamentSettings,
  TournamentNotFoundError,
  NotEnrollingError,
  NotEnoughActiveMembersError,
  ForbiddenError,
  InvalidKnockoutCutoffError,
  InvalidMatchFormatError,
} from "@/server/tournaments/tournamentService";
import { InvalidTeamSizeError } from "@/server/tournaments/pairingEngine";

const updateTournamentSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  format: z.enum(["SINGLES", "DOUBLES", "TEAM"]),
  teamSize: z.number().int().min(2).optional(),
  structure: z.enum(["SINGLE_ELIMINATION", "GROUP_KNOCKOUT"]).optional(),
  knockoutCutoff: z.number().int().positive().optional(),
  bestOf3: z.boolean().optional(),
  knockoutBestOf3: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = updateTournamentSchema.safeParse(
      await request.json().catch(() => null),
    );
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const tournament = await updateTournamentSettings({
      tournamentId,
      requestedByUserId: user.id,
      ...parsed.data,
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
    if (
      err instanceof NotEnoughActiveMembersError ||
      err instanceof InvalidTeamSizeError ||
      err instanceof InvalidKnockoutCutoffError ||
      err instanceof InvalidMatchFormatError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Failed to update tournament", err);
    return NextResponse.json(
      { error: "Could not update tournament" },
      { status: 500 },
    );
  }
}
