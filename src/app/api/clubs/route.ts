import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import { createClub } from "@/server/clubs/clubService";
import { listClubsForUser } from "@/server/membership/membershipService";

const createClubSchema = z.object({ name: z.string().min(1) });

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const clubs = await listClubsForUser(user.id);
    return NextResponse.json(
      { clubs, activeClubId: user.activeClubId },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);

    const parsed = createClubSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { club, membership } = await createClub({
      userId: user.id,
      name: parsed.data.name,
    });
    return NextResponse.json({ club, membership }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }
}
