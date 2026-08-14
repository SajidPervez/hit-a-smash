import { NextResponse } from "next/server";
import { destroySession } from "@/server/auth/sessionService";
import { SESSION_COOKIE, getCookie } from "@/server/auth/cookies";

export async function POST(request: Request) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token) {
    await destroySession(token);
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
