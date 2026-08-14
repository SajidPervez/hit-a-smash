import { NextResponse } from "next/server";
import { z } from "zod";
import { logIn, InvalidCredentialsError } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, sessionCookieOptions } from "@/server/auth/cookies";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(request: Request) {
  const parsed = loginSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const user = await logIn(parsed.data);
    const { token, expiresAt } = await createSession(user.id);

    const response = NextResponse.json({ user }, { status: 200 });
    response.cookies.set(
      SESSION_COOKIE,
      token,
      sessionCookieOptions(expiresAt),
    );
    return response;
  } catch (err) {
    if (err instanceof InvalidCredentialsError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    throw err;
  }
}
