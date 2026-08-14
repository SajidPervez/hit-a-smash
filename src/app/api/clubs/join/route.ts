import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import { joinClub, ClubNotFoundError } from "@/server/clubs/clubService";

const joinClubSchema = z.object({ inviteCode: z.string().min(1) });

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);

    const parsed = joinClubSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const membership = await joinClub({
      userId: user.id,
      inviteCode: parsed.data.inviteCode,
    });
    return NextResponse.json({ membership }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ClubNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    throw err;
  }
}
