import { describe, it, expect } from "vitest";
import { POST, PATCH } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

function matchResultRequest(
  matchId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(`http://localhost/api/matches/${matchId}/result`, opts),
    context: { params: Promise.resolve({ matchId }) },
  };
}

async function buildActiveClubWithTournament() {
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
  });
  return { tournament, memberships };
}

describe("POST /api/matches/:matchId/result", () => {
  it("records the result when the requester is a player in the match", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];
    const playerMembershipId = tournament.entrants.find(
      (e) => e.id === match.entrantAId,
    )!.members[0].membershipId;
    const player = memberships.find((m) => m.id === playerMembershipId)!;

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: player.token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.match.winnerId).toBe(match.entrantAId);
  });

  it("returns 403 when the requester is not a player or club admin", async () => {
    const { tournament } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];
    const { token: outsiderToken } = await signUpAndLogin();

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: outsiderToken,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 when there is no session", async () => {
    const { tournament } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
    });
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
  it("returns 403 for a removed player without changing the match", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();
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

    const { request, context } = matchResultRequest(match.id, {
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

  it("allows only one of two simultaneous result submissions", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];
    const first = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: memberships[0].token,
    });
    const second = matchResultRequest(match.id, {
      body: { scoreA: 15, scoreB: 21 },
      token: memberships[0].token,
    });

    const responses = await Promise.all([
      POST(first.request, first.context),
      POST(second.request, second.context),
    ]);
    const statuses = responses.map((response) => response.status).sort();
    const stored = await prisma.match.findUnique({
      where: { id: match.id },
    });

    expect(statuses).toEqual([200, 409]);
    expect([match.entrantAId, match.entrantBId]).toContain(stored?.winnerId);
  });
  it("rejects an administrator from another club", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];
    const { user, token } = await signUpAndLogin();
    await prisma.club.create({
      data: {
        name: "Other Club",
        inviteCode: `OTHER${Math.random()}`,
        memberships: {
          create: {
            userId: user.id,
            role: "ADMIN",
            status: "ACTIVE",
          },
        },
      },
    });

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
    expect(
      (await prisma.match.findUnique({ where: { id: match.id } }))?.winnerId,
    ).toBeNull();
    expect(memberships).toHaveLength(4);
  });
});

describe("PATCH /api/matches/:matchId/result", () => {
  it("corrects an already-decided match when the requester is a player in it", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];
    const playerMembershipId = tournament.entrants.find(
      (e) => e.id === match.entrantAId,
    )!.members[0].membershipId;
    const player = memberships.find((m) => m.id === playerMembershipId)!;

    const initial = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: player.token,
    });
    await POST(initial.request, initial.context);

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 15, scoreB: 21 },
      token: player.token,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.match.winnerId).toBe(match.entrantBId);
  });

  it("returns 409 when the match hasn't been decided yet", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
      token: memberships[0].token,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(409);
  });

  it("returns 401 when there is no session", async () => {
    const { tournament } = await buildActiveClubWithTournament();
    const match = tournament.matches[0];

    const { request, context } = matchResultRequest(match.id, {
      body: { scoreA: 21, scoreB: 15 },
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(401);
  });
});
