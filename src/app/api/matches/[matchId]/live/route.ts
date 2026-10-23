import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  requireActiveClubMembership,
  NotAMemberError,
} from "@/server/membership/membershipService";
import {
  getLiveMatch,
  MatchNotFoundError,
} from "@/server/tournaments/liveScoreService";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    // Only members of the match's club may watch it.
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { tournament: { select: { clubId: true } } },
    });
    if (!match) throw new MatchNotFoundError(matchId);
    await requireActiveClubMembership({
      userId: user.id,
      clubId: match.tournament.clubId,
    });

    const live = await getLiveMatch(matchId);
    return NextResponse.json({ live }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotAMemberError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MatchNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
}
