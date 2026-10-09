import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { jsonRequest } from "@/test/requestHelpers";
import { PUT } from "./route";

function startDateRequest(
  tournamentId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/tournaments/${tournamentId}/start-date`,
      { method: "PUT", ...opts },
    ),
    context: { params: Promise.resolve({ tournamentId }) },
  };
}

/** Club with an admin + 2 active members and an ENROLLING tournament. */
async function createClubWithTournament() {
  const club = await prisma.club.create({
    data: {
      name: "Start Date Club",
      inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    },
  });
  const admin = await signUp({
    email: `admin-${Math.random()}@example.com`,
    password: "password123",
    name: "Admin",
  });
  await prisma.membership.create({
    data: {
      userId: admin.id,
      clubId: club.id,
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });
  const adminToken = (await createSession(admin.id)).token;

  const memberEmails: string[] = [];
  for (let i = 0; i < 2; i++) {
    const member = await signUp({
      email: `member-${i}-${Math.random()}@example.com`,
      password: "password123",
      name: `Member ${i}`,
    });
    memberEmails.push(member.email);
    await prisma.membership.create({
      data: {
        userId: member.id,
        clubId: club.id,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
  }

  const tournament = await prisma.tournament.create({
    data: {
      clubId: club.id,
      title: "Spring Open",
      format: "SINGLES",
      status: "ENROLLING",
      structure: "SINGLE_ELIMINATION",
    },
  });

  return { club, admin, adminToken, memberEmails, tournament };
}

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * The start-date emails are sent fire-and-forget (notifyInBackground falls
 * back to an unawaited promise outside a request scope), so tests poll for
 * the skip-log lines each member's email produces.
 */
async function waitForSkipLines(
  logSpy: { mock: { calls: Array<unknown[]> } },
  minCount: number,
) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const count = logSpy.mock.calls.filter((args) =>
      String(args[0]).includes("delivery not configured"),
    ).length;
    if (count >= minCount) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

describe("PUT /api/tournaments/:tournamentId/start-date", () => {
  it("stores the date as UTC midnight for an admin", async () => {
    const { adminToken, tournament } = await createClubWithTournament();

    const { request, context } = startDateRequest(tournament.id, {
      body: { startsAt: "2025-07-04" },
      token: adminToken,
    });
    const response = await PUT(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tournament.startsAt).toBe("2025-07-04T00:00:00.000Z");
  });

  it("emails active members in the background when the date is set", async () => {
    const { adminToken, memberEmails, tournament } =
      await createClubWithTournament();
    const logSpy = vi.spyOn(console, "log");

    const { request, context } = startDateRequest(tournament.id, {
      body: { startsAt: "2025-07-04" },
      token: adminToken,
    });
    await PUT(request, context);

    // Delivery isn't configured in tests, so each member's email surfaces as
    // a skip log line naming the recipient — one per active member (admin
    // included), plus the summary line naming the member count.
    await waitForSkipLines(logSpy, memberEmails.length);
    const skipLines = logSpy.mock.calls
      .map((args) => String(args[0]))
      .filter((line) => line.includes("delivery not configured"));
    for (const email of memberEmails) {
      expect(skipLines.some((line) => line.includes(email))).toBe(true);
    }
  });

  it("doesn't email again when the same date is re-saved", async () => {
    const { adminToken, tournament } = await createClubWithTournament();
    const logSpy = vi.spyOn(console, "log");

    const first = startDateRequest(tournament.id, {
      body: { startsAt: "2025-07-04" },
      token: adminToken,
    });
    await PUT(first.request, first.context);
    // Admin + 2 members = 3 per-member skip lines, plus the summary line.
    await waitForSkipLines(logSpy, 4);
    const skipCountAfterFirst = logSpy.mock.calls.filter((args) =>
      String(args[0]).includes("delivery not configured"),
    ).length;

    const second = startDateRequest(tournament.id, {
      body: { startsAt: "2025-07-04" },
      token: adminToken,
    });
    await PUT(second.request, second.context);
    // Give any (wrongly) fired background send time to surface.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const skipCountAfterSecond = logSpy.mock.calls.filter((args) =>
      String(args[0]).includes("delivery not configured"),
    ).length;
    expect(skipCountAfterSecond).toBe(skipCountAfterFirst);
  });

  it("returns 403 for a non-admin member", async () => {
    const { club, tournament } = await createClubWithTournament();
    const member = await signUp({
      email: `plain-${Math.random()}@example.com`,
      password: "password123",
      name: "Plain",
    });
    await prisma.membership.create({
      data: {
        userId: member.id,
        clubId: club.id,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
    const token = (await createSession(member.id)).token;

    const { request, context } = startDateRequest(tournament.id, {
      body: { startsAt: "2025-07-04" },
      token,
    });
    const response = await PUT(request, context);

    expect(response.status).toBe(403);
  });

  it("rejects a malformed date", async () => {
    const { adminToken, tournament } = await createClubWithTournament();

    const { request, context } = startDateRequest(tournament.id, {
      body: { startsAt: "not-a-date" },
      token: adminToken,
    });
    const response = await PUT(request, context);

    expect(response.status).toBe(400);
  });

  it("returns 401 without a session", async () => {
    const { tournament } = await createClubWithTournament();

    const { request, context } = startDateRequest(tournament.id, {
      body: { startsAt: "2025-07-04" },
    });
    const response = await PUT(request, context);

    expect(response.status).toBe(401);
  });
});
