import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, UnauthorizedError } from "@/server/auth/requestAuth";
import { SESSION_COOKIE, getCookie } from "@/server/auth/cookies";
import {
  updateProfile,
  DuplicateEmailError,
  SocialOnlyAccountError,
  PasswordConfirmationError,
} from "@/server/auth/authService";

const updateProfileSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  currentPassword: z.string().optional(),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireUser(request);

    const parsed = updateProfileSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const updated = await updateProfile({
      userId: user.id,
      name: parsed.data.name,
      email: parsed.data.email,
      currentPassword: parsed.data.currentPassword,
      currentSessionToken: getCookie(request, SESSION_COOKIE) ?? undefined,
    });
    return NextResponse.json({ user: updated }, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof DuplicateEmailError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof SocialOnlyAccountError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof PasswordConfirmationError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    throw err;
  }
}
