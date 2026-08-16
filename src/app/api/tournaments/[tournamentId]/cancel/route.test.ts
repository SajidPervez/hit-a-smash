import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createTournament } from "@/server/tournaments/tournamentService";

function cancelRequest(tournamentId: string, opts: { token?: string }) {
  return {
    request: jsonRequest(
      `http://localhost/api/tournaments/${tournamentId}/cancel`,
      { body: {}, token: opts.token },
    ),
    context: { params: Promise.resolve({ tournamentId }) },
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
  const tournament = await createTournament({
    clubId: club.id,
    format: "SINGLES",
    requestedByUserId: memberships[0].userId,
  });
  return { tournament, memberships };
}

describe("POST /api/tournaments/:tournamentId/cancel", () => {
  it("cancels the tournament when requested by an admin", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();

    const { request, context } = cancelRequest(tournament.id, {
      token: memberships[0].token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tournament.status).toBe("CANCELLED");
  });

  it("returns 403 when the requester is not an admin", async () => {
    const { tournament, memberships } = await buildActiveClubWithTournament();

    const { request, context } = cancelRequest(tournament.id, {
      token: memberships[1].token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 when there is no session", async () => {
    const { tournament } = await buildActiveClubWithTournament();

    const { request, context } = cancelRequest(tournament.id, {});
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
