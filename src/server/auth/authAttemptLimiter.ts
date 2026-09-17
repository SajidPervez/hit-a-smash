import { prisma } from "@/lib/prisma";

const WINDOW_MS = 15 * 60 * 1000;
const IP_LIMIT = 10;
const EMAIL_LIMIT = 5;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getRequestIp(request: Request): string {
  if (process.env.AUTH_TRUST_PROXY !== "true") {
    return "unknown";
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const firstAddress = forwardedFor?.split(",", 1)[0]?.trim();
  return firstAddress || "unknown";
}

export async function consumeAuthAttempt(input: {
  routeKey: string;
  ip: string;
  email: string;
}): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const now = new Date();
  const windowStart = new Date(
    Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS,
  );
  const expiresAt = new Date(windowStart.getTime() + WINDOW_MS);
  const emailSubject = `email:${normalizeEmail(input.email)}`;
  const ipSubject = `ip:${input.ip || "unknown"}`;

  // The IP and email windows are independent counters (neither read
  // reflects the other), so they don't need to run inside a $transaction.
  // Wrapping them in one previously required a single pooled connection to
  // be reserved for both round trips within Prisma's default 2s "maxWait",
  // which a slow/cold connection (e.g. Neon) can miss, failing the whole
  // login with a P2028 "unable to start a transaction" error.
  const [ipWindow, emailWindow] = await Promise.all([
    prisma.authAttemptWindow.upsert({
      where: {
        routeKey_subjectKey_windowStart: {
          routeKey: input.routeKey,
          subjectKey: ipSubject,
          windowStart,
        },
      },
      create: {
        routeKey: input.routeKey,
        subjectKey: ipSubject,
        windowStart,
        expiresAt,
        count: 1,
      },
      update: { count: { increment: 1 } },
    }),
    prisma.authAttemptWindow.upsert({
      where: {
        routeKey_subjectKey_windowStart: {
          routeKey: input.routeKey,
          subjectKey: emailSubject,
          windowStart,
        },
      },
      create: {
        routeKey: input.routeKey,
        subjectKey: emailSubject,
        windowStart,
        expiresAt,
        count: 1,
      },
      update: { count: { increment: 1 } },
    }),
  ]);

  const allowed = ipWindow.count <= IP_LIMIT && emailWindow.count <= EMAIL_LIMIT;
  return {
    allowed,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((expiresAt.getTime() - now.getTime()) / 1000),
    ),
  };
}
