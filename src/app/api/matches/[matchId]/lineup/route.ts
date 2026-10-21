import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  setTrioLineup,
  InvalidLineupError,
} from "@/server/tournaments/matchLineupService";
import {
  AlreadyDecidedError,
  ForbiddenError,
  MatchNotFoundError,
  TournamentNotActiveError,
} from "@/server/tournaments/matchService";

const schema = z.object({
  entrantId: z.string(),
  membershipIds: z.array(z.string()).length(2),
});

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ matchId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { matchId } = await params;

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const lineup = await setTrioLineup({
      matchId,
      requestedByUserId: user.id,
      ...parsed.data,
    });
    return NextResponse.json({ lineup }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MatchNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (
      err instanceof AlreadyDecidedError ||
      err instanceof TournamentNotActiveError
    ) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof InvalidLineupError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Failed to set lineup", err);
    return NextResponse.json({ error: "Could not set the lineup" }, { status: 500 });
  }
}
