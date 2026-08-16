import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  updateSkillLevel,
  ForbiddenError,
  InvalidSkillLevelError,
  NotActiveMemberError,
} from "@/server/onboarding/onboardingService";

const updateSkillLevelSchema = z.object({
  skillLevel: z.number().int(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ membershipId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { membershipId } = await params;

    const parsed = updateSkillLevelSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const membership = await updateSkillLevel({
      membershipId,
      requestedByUserId: user.id,
      skillLevel: parsed.data.skillLevel,
    });
    return NextResponse.json({ membership }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof InvalidSkillLevelError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof NotActiveMemberError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
