import { describe, expect, it } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createTournament } from "@/server/tournaments/tournamentService";

function pauseRequest(tournamentId: string, token?: string) {
  return {
    request: jsonRequest(
      `http://localhost/api/tournaments/${tournamentId}/pause`,
      { body: {}, token },
    ),
    context: { params: Promise.resolve({ tournamentId }) },
  };
}

async function buildClubWithTournament() {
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

describe("POST /api/tournaments/:tournamentId/pause", () => {
  it("pauses an enrolling tournament for an active admin", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    const { request, context } = pauseRequest(
      tournament.id,
      memberships[0].token,
    );

    const response = await POST(request, context);

    expect(response.status).toBe(200);
    expect((await response.json()).tournament.status).toBe("PAUSED");
  });

  it("returns 403 for a non-admin", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    const { request, context } = pauseRequest(
      tournament.id,
      memberships[1].token,
    );

    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 without a session", async () => {
    const { tournament } = await buildClubWithTournament();
    const { request, context } = pauseRequest(tournament.id);

    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
