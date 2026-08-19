import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

function gameResultRequest(
  matchId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(`http://localhost/api/matches/${matchId}/games`, opts),
    context: { params: Promise.resolve({ matchId }) },
  };
}

async function buildGroupKnockoutTournament() {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (let i = 0; i < 4; i++) {
    const { user, token } = await signUpAndLogin();
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
      },
    });
    memberships.push({ ...membership, token });
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    format: "SINGLES",
    requestedByUserId: memberships[0].userId,
    memberIds: memberships.map((m) => m.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 4,
  });
  return { tournament, memberships };
}

describe("POST /api/matches/:matchId/games", () => {
  it("records a game and returns 201, without deciding the match on a single game", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];

    const { request, context } = gameResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: memberships[0].token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.game.gameNumber).toBe(1);
    expect(body.match.winnerId).toBeNull();
  });

  it("decides the match once a side wins 2 games", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];

    const first = gameResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 10 },
      token: memberships[0].token,
    });
    await POST(first.request, first.context);

    const second = gameResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 10 },
      token: memberships[0].token,
    });
    const response = await POST(second.request, second.context);

    const body = await response.json();
    expect(body.match.winnerId).toBe(match.entrantAId);
  });

  it("returns 400 when the match isn't part of a GROUP_KNOCKOUT tournament", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
    });
    const memberships = [];
    for (let i = 0; i < 4; i++) {
      const { user, token } = await signUpAndLogin();
      const membership = await prisma.membership.create({
        data: {
          userId: user.id,
          clubId: club.id,
          role: i === 0 ? "ADMIN" : "MEMBER",
          status: "ACTIVE",
          skillLevel: 3,
        },
      });
      memberships.push({ ...membership, token });
    }
    const singleElim = await createAndFinalizeTournament({
      clubId: club.id,
      format: "SINGLES",
      requestedByUserId: memberships[0].userId,
      memberIds: memberships.map((m) => m.id),
    });

    const { request, context } = gameResultRequest(singleElim.matches[0].id, {
      body: { scoreA: 21, scoreB: 15 },
      token: memberships[0].token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(400);
  });

  it("returns 401 when there is no session", async () => {
    const { tournament } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];

    const { request, context } = gameResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
    });
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
