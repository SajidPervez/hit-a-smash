import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  createTournament,
  NotEnoughActiveMembersError,
  ForbiddenError,
  InvalidKnockoutCutoffError,
  InvalidMatchFormatError,
} from "@/server/tournaments/tournamentService";
import { InvalidTeamSizeError } from "@/server/tournaments/pairingEngine";

const createTournamentSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  format: z.enum(["SINGLES", "DOUBLES", "TEAM"]),
  teamSize: z.number().int().min(2).optional(),
  structure: z.enum(["SINGLE_ELIMINATION", "GROUP_KNOCKOUT"]).optional(),
  knockoutCutoff: z.number().int().positive().optional(),
  bestOf3: z.boolean().optional(),
  knockoutBestOf3: z.boolean().optional(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { clubId } = await params;

    const parsed = createTournamentSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const tournament = await createTournament({
      clubId,
      requestedByUserId: user.id,
      title: parsed.data.title,
      format: parsed.data.format,
      teamSize: parsed.data.teamSize,
      structure: parsed.data.structure,
      knockoutCutoff: parsed.data.knockoutCutoff,
      bestOf3: parsed.data.bestOf3,
      knockoutBestOf3: parsed.data.knockoutBestOf3,
    });
    return NextResponse.json({ tournament }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof NotEnoughActiveMembersError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof InvalidTeamSizeError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof InvalidKnockoutCutoffError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof InvalidMatchFormatError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Failed to create tournament", err);
    return NextResponse.json(
      { error: "Could not create tournament" },
      { status: 500 },
    );
  }
}
