import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  switchActiveClub,
  NotAMemberError,
} from "@/server/membership/membershipService";

const setActiveClubSchema = z.object({ clubId: z.string().min(1) });

export async function POST(request: Request) {
  try {
    const authUser = await requireUser(request);

    const parsed = setActiveClubSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const user = await switchActiveClub({
      userId: authUser.id,
      clubId: parsed.data.clubId,
    });
    return NextResponse.json({ user }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof NotAMemberError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}
