import { NextResponse } from "next/server";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  clearAdminSkillOverride,
  OverrideForbiddenError,
  MembershipNotFoundError,
  NotActiveMemberError,
} from "@/server/membership/skillRatingService";
import { InvalidSkillLevelError } from "@/server/onboarding/onboardingService";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ membershipId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { membershipId } = await params;

    const membership = await clearAdminSkillOverride({
      membershipId,
      requestedByUserId: user.id,
    });
    return NextResponse.json({ membership }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof OverrideForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof MembershipNotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    if (err instanceof NotActiveMemberError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof InvalidSkillLevelError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
