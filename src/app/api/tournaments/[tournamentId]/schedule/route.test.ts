import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { jsonRequest } from "@/test/requestHelpers";
import { PUT } from "./route";

const body = {
  timeZone: "Europe/London",
  matchMinutes: 20,
  sessions: [{ date: "2026-11-07", startTime: "09:00", endTime: "13:00" }],
};

function scheduleRequest(tournamentId: string, opts: { body: unknown; token?: string }) {
  return {
    request: jsonRequest(`http://localhost/api/tournaments/${tournamentId}/schedule`, {
      method: "PUT",
      ...opts,
    }),
    context: { params: Promise.resolve({ tournamentId }) },
  };
}

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Route Club", inviteCode: `CODE${Math.random()}` },
  });
  const tokens: Record<string, string> = {};
  for (const role of ["ADMIN", "MEMBER"] as const) {
    const user = await signUp({
      email: `${role}-${Math.random()}@example.com`,
      password: "password123",
      name: role,
    });
    await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role,
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
    tokens[role] = (await createSession(user.id)).token;
  }
  const tournament = await prisma.tournament.create({
    data: {
      clubId: club.id,
      title: "Open",
      format: "SINGLES",
      status: "ACTIVE",
      structure: "SINGLE_ELIMINATION",
    },
  });
  return { tokens, tournament };
}

describe("PUT /api/tournaments/:tournamentId/schedule", () => {
  it("saves the plan for an admin", async () => {
    const { tokens, tournament } = await setup();
    const { request, context } = scheduleRequest(tournament.id, { body, token: tokens.ADMIN });
    const response = await PUT(request, context);
    expect(response.status).toBe(200);
    const saved = await response.json();
    expect(saved.tournament.matchMinutes).toBe(20);
    expect(saved.tournament.sessions).toHaveLength(1);
  });

  it("saves the weekdays extra sessions fall on", async () => {
    const { tokens, tournament } = await setup();
    const { request, context } = scheduleRequest(tournament.id, {
      body: { ...body, repeatWeekdays: [3, 6] },
      token: tokens.ADMIN,
    });
    const response = await PUT(request, context);
    expect(response.status).toBe(200);
    expect((await response.json()).tournament.repeatWeekdays).toBe("3,6");
  });

  it("rejects an empty weekday list with a reason", async () => {
    const { tokens, tournament } = await setup();
    const { request, context } = scheduleRequest(tournament.id, {
      body: { ...body, repeatWeekdays: [] },
      token: tokens.ADMIN,
    });
    const response = await PUT(request, context);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/at least one weekday/i);
  });

  it("turns away members and signed-out visitors", async () => {
    const { tokens, tournament } = await setup();
    const asMember = scheduleRequest(tournament.id, { body, token: tokens.MEMBER });
    expect((await PUT(asMember.request, asMember.context)).status).toBe(403);
    const anonymous = scheduleRequest(tournament.id, { body });
    expect((await PUT(anonymous.request, anonymous.context)).status).toBe(401);
    expect(await prisma.tournamentSession.count()).toBe(0);
  });

  it("explains an invalid schedule with a 400", async () => {
    const { tokens, tournament } = await setup();
    const { request, context } = scheduleRequest(tournament.id, {
      body: { ...body, matchMinutes: 600 },
      token: tokens.ADMIN,
    });
    const response = await PUT(request, context);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/minutes per match/i);
  });

  it("rejects a malformed body", async () => {
    const { tokens, tournament } = await setup();
    const { request, context } = scheduleRequest(tournament.id, {
      body: { sessions: "nope" },
      token: tokens.ADMIN,
    });
    expect((await PUT(request, context)).status).toBe(400);
  });

  it("404s for a tournament that doesn't exist", async () => {
    const { tokens } = await setup();
    const { request, context } = scheduleRequest("nope", { body, token: tokens.ADMIN });
    expect((await PUT(request, context)).status).toBe(404);
  });
});
