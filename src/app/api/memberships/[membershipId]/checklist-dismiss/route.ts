import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import {
  dismissSetupChecklist,
  ForbiddenError,
} from "@/server/onboarding/onboardingService";

// No payload needed; the client posts an empty JSON object.
const dismissSchema = z.object({});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ membershipId: string }> },
) {
  try {
    const user = await requireUser(request);
    const { membershipId } = await params;

    const parsed = dismissSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    await dismissSetupChecklist({ membershipId, userId: user.id });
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
