import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  completeOnboardingTour,
  ForbiddenError,
} from "@/server/onboarding/onboardingService";

// No payload needed; the client posts an empty JSON object.
const tourCompleteSchema = z.object({});

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);

    const parsed = tourCompleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    await completeOnboardingTour({ userId: user.id });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}
