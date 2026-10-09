import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import { InvalidSkillLevelError } from "@/server/onboarding/onboardingService";
import {
  rateMember,
  MembershipNotFoundError,
  ForbiddenError,
  SelfRatingError,
  NotActiveMemberError,
} from "@/server/membership/skillRatingService";

const rateSchema = z.object({
  skillLevel: z.number().int(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ membershipId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { membershipId } = await params;

    const parsed = rateSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const membership = await rateMember({
      targetMembershipId: membershipId,
      requestedByUserId: user.id,
      value: parsed.data.skillLevel,
    });
    return NextResponse.json({ membership }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof InvalidSkillLevelError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (
      err instanceof MembershipNotFoundError ||
      err instanceof ForbiddenError ||
      err instanceof SelfRatingError ||
      err instanceof NotActiveMemberError
    ) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}
