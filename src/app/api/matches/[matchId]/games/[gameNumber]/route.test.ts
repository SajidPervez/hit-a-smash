import { describe, it, expect } from "vitest";
import { PATCH } from "./route";
import { POST as postGame } from "../route";
import { POST as postForfeit } from "../../forfeit/route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

function correctGameRequest(
  matchId: string,
  gameNumber: number,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/matches/${matchId}/games/${gameNumber}`,
      { ...opts, method: "PATCH" },
    ),
    context: { params: Promise.resolve({ matchId, gameNumber: String(gameNumber) }) },
  };
}

function gameResultRequest(matchId: string, opts: { body: unknown; token?: string }) {
  return {
    request: jsonRequest(`http://localhost/api/matches/${matchId}/games`, opts),
    context: { params: Promise.resolve({ matchId }) },
  };
}

function forfeitRequest(matchId: string, opts: { body: unknown; token?: string }) {
  return {
    request: jsonRequest(`http://localhost/api/matches/${matchId}/forfeit`, opts),
    context: { params: Promise.resolve({ matchId }) },
  };
}

async function buildGroupKnockoutTournament(cutoff: number) {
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
    knockoutCutoff: cutoff,
  });
  return { tournament, memberships };
}

describe("PATCH /api/matches/:matchId/games/:gameNumber", () => {
  it("corrects a recorded game and returns 200", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament(4);
    const match = tournament.matches[0];
    const admin = memberships[0].token;

    const first = gameResultRequest(match.id, { body: { scoreA: 21, scoreB: 10 }, token: admin });
    await postGame(first.request, first.context);

    const { request, context } = correctGameRequest(match.id, 1, {
      body: { scoreA: 21, scoreB: 5 },
      token: admin,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    const game1 = body.match.games.find((g: { gameNumber: number }) => g.gameNumber === 1);
    expect(game1.scoreB).toBe(5);
  });

  it("returns 404 for an unknown gameNumber", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament(4);
    const match = tournament.matches[0];
    const admin = memberships[0].token;

    const first = gameResultRequest(match.id, { body: { scoreA: 21, scoreB: 10 }, token: admin });
    await postGame(first.request, first.context);

    const { request, context } = correctGameRequest(match.id, 5, {
      body: { scoreA: 21, scoreB: 10 },
      token: admin,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(404);
  });

  it("returns 409 once a downstream knockout match has already been decided", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament(2);
    const admin = memberships[0].token;
    const [recordedMatch, ...restMatches] = tournament.matches;

    const g1 = gameResultRequest(recordedMatch.id, { body: { scoreA: 21, scoreB: 10 }, token: admin });
    await postGame(g1.request, g1.context);
    const g2 = gameResultRequest(recordedMatch.id, { body: { scoreA: 21, scoreB: 10 }, token: admin });
    await postGame(g2.request, g2.context);

    for (const m of restMatches) {
      const { request, context } = forfeitRequest(m.id, {
        body: { forfeitingEntrantId: m.entrantBId },
        token: admin,
      });
      await postForfeit(request, context);
    }

    const bracket = await prisma.match.findMany({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });
    const { request: forfeitReq, context: forfeitCtx } = forfeitRequest(bracket[0].id, {
      body: { forfeitingEntrantId: bracket[0].entrantAId },
      token: admin,
    });
    await postForfeit(forfeitReq, forfeitCtx);

    const { request, context } = correctGameRequest(recordedMatch.id, 1, {
      body: { scoreA: 21, scoreB: 2 },
      token: admin,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(409);
  }, 180000);

  it("returns 401 when there is no session", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament(4);
    const match = tournament.matches[0];
    const admin = memberships[0].token;

    const first = gameResultRequest(match.id, { body: { scoreA: 21, scoreB: 10 }, token: admin });
    await postGame(first.request, first.context);

    const { request, context } = correctGameRequest(match.id, 1, {
      body: { scoreA: 21, scoreB: 5 },
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(401);
  });
});
