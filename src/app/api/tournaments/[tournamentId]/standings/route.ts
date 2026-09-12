import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  requireActiveClubMembership,
  NotAMemberError,
} from "@/server/membership/membershipService";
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
    const user = await requireUser(request);
    const { tournamentId } = await params;
    const tournament = await prisma.tournament.findUnique({
      where: { id: tournamentId },
      select: { clubId: true },
    });
    if (!tournament) {
      throw new TournamentNotFoundError(tournamentId);
    }
    await requireActiveClubMembership({
      userId: user.id,
      clubId: tournament.clubId,
    });

    const standings = await getGroupStandings(tournamentId);
    return NextResponse.json(standings, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotAMemberError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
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
