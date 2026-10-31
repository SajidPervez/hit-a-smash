import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { addCourt, assignMatchCourt } from "@/server/clubs/courtService";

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

async function recordGame(matchId: string, token: string) {
  const { request, context } = gameResultRequest(matchId, {
    body: { scoreA: 21, scoreB: 10 },
    token,
  });
  return POST(request, context);
}

async function completeGroupMatch(
  matchId: string,
  token: string,
  games = 2,
) {
  for (let i = 0; i < games; i++) {
    const response = await recordGame(matchId, token);
    expect(response.status).toBe(201);
  }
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
  it("returns 403 for a removed player without changing the match", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];
    const playerMembershipId = tournament.entrants.find(
      (entrant) => entrant.id === match.entrantAId,
    )!.members[0].membershipId;
    const player = memberships.find(
      (membership) => membership.id === playerMembershipId,
    )!;
    await prisma.membership.update({
      where: { id: player.id },
      data: { status: "REMOVED" },
    });

    const { request, context } = gameResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: player.token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
    expect(
      (await prisma.membership.findUnique({ where: { id: player.id } }))?.status,
    ).toBe("REMOVED");
    expect(
      (await prisma.match.findUnique({ where: { id: match.id } }))?.winnerId,
    ).toBeNull();
  });
  it("creates one knockout bracket when simultaneous group finalizations finish", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const groupMatches = tournament.matches.filter(
      (match) => match.stage === "GROUP",
    );
    const finalGroupMatch = groupMatches[groupMatches.length - 1];

    for (const match of groupMatches.slice(0, -1)) {
      await completeGroupMatch(match.id, memberships[0].token);
    }
    await completeGroupMatch(finalGroupMatch.id, memberships[0].token, 1);

    const first = recordGame(finalGroupMatch.id, memberships[0].token);
    const second = recordGame(finalGroupMatch.id, memberships[0].token);
    const responses = await Promise.all([first, second]);
    const statuses = responses.map((response) => response.status).sort();
    const knockoutCount = await prisma.match.count({
      where: { tournamentId: tournament.id, stage: "KNOCKOUT" },
    });

    expect(statuses).toEqual([201, 409]);
    expect(knockoutCount).toBe(2);
  });
  it("creates one next knockout round for simultaneous match finalizations", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const groupMatches = tournament.matches.filter(
      (match) => match.stage === "GROUP",
    );
    for (const match of groupMatches) {
      await completeGroupMatch(match.id, memberships[0].token);
    }

    const roundOneMatches = await prisma.match.findMany({
      where: {
        tournamentId: tournament.id,
        stage: "KNOCKOUT",
        round: 1,
      },
      orderBy: { id: "asc" },
    });
    expect(roundOneMatches).toHaveLength(2);
    for (const match of roundOneMatches.slice(0, 2)) {
      await completeGroupMatch(match.id, memberships[0].token, 1);
    }

    const responses = await Promise.all(
      roundOneMatches.slice(0, 2).map((match) =>
        recordGame(match.id, memberships[0].token),
      ),
    );
    const nextRoundCount = await prisma.match.count({
      where: {
        tournamentId: tournament.id,
        stage: "KNOCKOUT",
        round: 2,
      },
    });

    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    expect(nextRoundCount).toBe(1);
  });
});

describe("POST /api/matches/:matchId/games: a player busy in another match", () => {
  /** `first` is on court now; `second` shares a player with it and is held. */
  async function heldPair() {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const first = tournament.matches[0];
    const second = tournament.matches.find(
      (m) => m.id !== first.id && [m.entrantAId, m.entrantBId].includes(first.entrantAId),
    )!;
    const court = await addCourt({ clubId: tournament.clubId, requestedByUserId: memberships[0].userId });
    await assignMatchCourt({
      matchId: first.id,
      requestedByUserId: memberships[0].userId,
      courtId: court.id,
    });
    return { second, memberships };
  }

  const post = (matchId: string, token: string, extra: object = {}) => {
    const { request, context } = gameResultRequest(matchId, {
      body: { scoreA: 21, scoreB: 10, ...extra },
      token,
    });
    return POST(request, context);
  };

  it("refuses with the reason (409) and records nothing", async () => {
    const { second, memberships } = await heldPair();

    const response = await post(second.id, memberships[0].token);

    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/other match \(Court 1\) hasn't been scored yet/);
    expect(await prisma.game.count({ where: { matchId: second.id } })).toBe(0);
  });

  it("lets a club admin score it anyway with overrideHold", async () => {
    const { second, memberships } = await heldPair();

    const response = await post(second.id, memberships[0].token, { overrideHold: true });

    expect(response.status).toBe(201);
    expect(await prisma.game.count({ where: { matchId: second.id } })).toBe(1);
  });

  it("turns away a player who asks to override (403)", async () => {
    const { second, memberships } = await heldPair();
    const secondMembers = await prisma.entrantMember.findMany({
      where: { entrantId: { in: [second.entrantAId, second.entrantBId!] } },
      include: { membership: true },
    });
    const player = memberships.find((m) =>
      secondMembers.some((x) => x.membershipId === m.id && m.role === "MEMBER"),
    )!;

    const response = await post(second.id, player.token, { overrideHold: true });

    expect(response.status).toBe(403);
    expect(await prisma.game.count({ where: { matchId: second.id } })).toBe(0);
  });
});
