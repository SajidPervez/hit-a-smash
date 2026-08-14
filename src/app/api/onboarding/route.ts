import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  submitSkillLevel,
  InvalidSkillLevelError,
  ForbiddenError,
} from "@/server/onboarding/onboardingService";

const onboardingSchema = z.object({
  membershipId: z.string().min(1),
  skillLevel: z.number(),
});

export async function POST(request: Request) {
  try {
    const user = await requireUser(request);

    const parsed = onboardingSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const membership = await submitSkillLevel({
      membershipId: parsed.data.membershipId,
      userId: user.id,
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
    throw err;
  }
}
