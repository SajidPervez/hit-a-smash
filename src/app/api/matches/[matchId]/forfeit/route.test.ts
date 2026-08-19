import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";

function forfeitRequest(
  matchId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(`http://localhost/api/matches/${matchId}/forfeit`, opts),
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

describe("POST /api/matches/:matchId/forfeit", () => {
  it("records a loss for the forfeiting entrant", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];

    const { request, context } = forfeitRequest(match.id, {
      body: { forfeitingEntrantId: match.entrantAId },
      token: memberships[0].token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.match.winnerId).toBe(match.entrantBId);
  });

  it("returns 400 for a forfeitingEntrantId not in the match", async () => {
    const { tournament, memberships } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];

    const { request, context } = forfeitRequest(match.id, {
      body: { forfeitingEntrantId: "not-a-real-entrant" },
      token: memberships[0].token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(400);
  });

  it("returns 401 when there is no session", async () => {
    const { tournament } = await buildGroupKnockoutTournament();
    const match = tournament.matches[0];

    const { request, context } = forfeitRequest(match.id, {
      body: { forfeitingEntrantId: match.entrantAId },
    });
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
