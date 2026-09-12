import { describe, it, expect } from "vitest";
import { GET } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

function standingsRequest(tournamentId: string, token?: string) {
  return {
    request: jsonRequest(
      `http://localhost/api/tournaments/${tournamentId}/standings`,
      { method: "GET", token },
    ),
    context: { params: Promise.resolve({ tournamentId }) },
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

describe("GET /api/tournaments/:tournamentId/standings", () => {
  it("returns standings for every entrant, even before any matches are decided", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();

    const { request, context } = standingsRequest(tournament.id, memberships[0].token);
    const response = await GET(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.standings).toHaveLength(4);
    body.standings.forEach((s: { wins: number; losses: number }) => {
      expect(s.wins).toBe(0);
      expect(s.losses).toBe(0);
    });
  });

  it("returns 400 for a SINGLE_ELIMINATION tournament", async () => {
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

    const { request, context } = standingsRequest(singleElim.id, memberships[0].token);
    const response = await GET(request, context);

    expect(response.status).toBe(400);
  });

  it("returns 401 when there is no session", async () => {
    const { tournament } = await buildGroupKnockoutTournament();

    const { request, context } = standingsRequest(tournament.id);
    const response = await GET(request, context);

    expect(response.status).toBe(401);
  });
  it("returns 403 to an active member of another club", async () => {
    const { tournament } = await buildGroupKnockoutTournament();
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

    const { request, context } = standingsRequest(tournament.id, token);
    const response = await GET(request, context);

    expect(response.status).toBe(403);
  });
});
