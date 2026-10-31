import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  InvalidScheduleError,
  MAX_SESSIONS,
  setScheduleConfig,
} from "@/server/tournaments/scheduleConfigService";
import {
  ForbiddenError,
  TournamentArchivedError,
  TournamentNotFoundError,
} from "@/server/tournaments/tournamentService";

const setScheduleSchema = z.object({
  /** IANA timezone the sessions' wall-clock times are in. */
  timeZone: z.string().min(1).max(64).nullable(),
  /** Average minutes per match; null (with no sessions) clears the plan. */
  matchMinutes: z.number().nullable(),
  /** Weekdays (0 = Sunday) extra sessions fall on; null or absent = every day. */
  repeatWeekdays: z.array(z.number()).max(7).nullable().optional(),
  sessions: z
    .array(
      z.object({
        date: z.string(),
        startTime: z.string(),
        endTime: z.string(),
      }),
    )
    .max(MAX_SESSIONS),
});

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ tournamentId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { tournamentId } = await params;

    const parsed = setScheduleSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const tournament = await setScheduleConfig({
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
    if (
      err instanceof TournamentNotFoundError ||
      err instanceof TournamentArchivedError
    ) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof InvalidScheduleError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
