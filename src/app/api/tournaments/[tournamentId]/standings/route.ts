import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  getGroupStandings,
  TournamentNotFoundError,
  NotGroupKnockoutTournamentError,
} from "@/server/tournaments/groupMatchService";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    await requireUser(request);
    const { tournamentId } = await params;

    const standings = await getGroupStandings(tournamentId);
    return NextResponse.json(standings, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof TournamentNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof NotGroupKnockoutTournamentError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
