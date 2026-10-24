import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  setEntrantName,
  EntrantNotFoundError,
  NotYourTeamError,
  TournamentFinishedError,
  InvalidTeamNameError,
  TeamNameTakenError,
} from "@/server/tournaments/entrantNameService";

// The service enforces the real limit; this just keeps absurd bodies out.
const nameSchema = z.object({ name: z.string().max(200).nullable() });

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ entrantId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { entrantId } = await params;

    const parsed = nameSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const entrant = await setEntrantName({
      entrantId,
      requestedByUserId: user.id,
      name: parsed.data.name,
    });
    return NextResponse.json({ entrant: { id: entrant.id, name: entrant.name } });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotYourTeamError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof EntrantNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof TournamentFinishedError || err instanceof TeamNameTakenError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof InvalidTeamNameError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
