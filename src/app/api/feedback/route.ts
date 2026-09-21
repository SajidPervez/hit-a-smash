import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/auth/requestAuth";
import {
  consumeAuthAttempt,
  getRequestIp,
} from "@/server/auth/authAttemptLimiter";
import { createFeedback } from "@/server/feedback/feedbackService";

// The screenshot arrives as a JPEG data URL produced in the browser. Cap it
// well below anything that could hurt the DB or the Resend attachment limit.
const MAX_SCREENSHOT_LENGTH = 4_000_000;

const feedbackSchema = z.object({
  type: z.enum(["BUG", "FEATURE", "OTHER"]),
  message: z.string().trim().min(1).max(5000),
  // Only used for signed-out visitors; ignored when a session exists.
  email: z.string().email().max(320).optional(),
  pageUrl: z.string().max(2000).optional(),
  screenshot: z
    .string()
    .startsWith("data:image/")
    .max(MAX_SCREENSHOT_LENGTH)
    .optional(),
});

export async function POST(request: Request) {
  const parsed = feedbackSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const user = await getCurrentUser(request);
  const userEmail = user?.email ?? parsed.data.email ?? null;
  const limit = await consumeAuthAttempt({
    routeKey: "feedback",
    ip: getRequestIp(request),
    // Anonymous submissions share one bucket; signed-in users get their own.
    email: userEmail ?? "anonymous",
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many feedback submissions" },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  const id = await createFeedback({
    type: parsed.data.type,
    message: parsed.data.message,
    userId: user?.id ?? null,
    userEmail,
    userName: user?.name ?? null,
    pageUrl: parsed.data.pageUrl ?? null,
    userAgent: request.headers.get("user-agent")?.slice(0, 512) ?? null,
    screenshotDataUrl: parsed.data.screenshot ?? null,
  });

  return NextResponse.json({ id }, { status: 201 });
}
