import { describe, expect, it } from "vitest";
import { PATCH } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createTournament } from "@/server/tournaments/tournamentService";

function patchRequest(tournamentId: string, body: unknown, token?: string) {
  return {
    request: jsonRequest(`http://localhost/api/tournaments/${tournamentId}`, {
      method: "PATCH",
      body,
      token,
    }),
    context: { params: Promise.resolve({ tournamentId }) },
  };
}

async function buildClubWithTournament(memberCount = 8) {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const memberships = [];
  for (let i = 0; i < memberCount; i++) {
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
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 4,
    requestedByUserId: memberships[0].userId,
  });
  return { club, tournament, memberships };
}

describe("PATCH /api/tournaments/:tournamentId", () => {
  it("lets an admin change settings while ENROLLING and keeps enrollments", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    await prisma.enrollment.create({
      data: { tournamentId: tournament.id, membershipId: memberships[1].id },
    });
    const { request, context } = patchRequest(
      tournament.id,
      {
        title: "Renamed",
        format: "SINGLES",
        structure: "GROUP_KNOCKOUT",
        knockoutCutoff: 8,
      },
      memberships[0].token,
    );

    const response = await PATCH(request, context);

    expect(response.status).toBe(200);
    const { tournament: updated } = await response.json();
    expect(updated.title).toBe("Renamed");
    expect(updated.knockoutCutoff).toBe(8);
    expect(
      await prisma.enrollment.count({ where: { tournamentId: tournament.id } }),
    ).toBe(1);
  });

  it("clears the cutoff when switching to single elimination", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    const { request, context } = patchRequest(
      tournament.id,
      { format: "SINGLES", structure: "SINGLE_ELIMINATION" },
      memberships[0].token,
    );

    const response = await PATCH(request, context);

    expect(response.status).toBe(200);
    const { tournament: updated } = await response.json();
    expect(updated.structure).toBe("SINGLE_ELIMINATION");
    expect(updated.knockoutCutoff).toBeNull();
  });

  it("rejects a cutoff that is not a power of 2", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    const { request, context } = patchRequest(
      tournament.id,
      { format: "SINGLES", structure: "GROUP_KNOCKOUT", knockoutCutoff: 6 },
      memberships[0].token,
    );

    expect((await PATCH(request, context)).status).toBe(400);
  });

  it("rejects a cutoff larger than the club can support", async () => {
    const { tournament, memberships } = await buildClubWithTournament(8);
    const { request, context } = patchRequest(
      tournament.id,
      { format: "DOUBLES", structure: "GROUP_KNOCKOUT", knockoutCutoff: 8 },
      memberships[0].token,
    );

    expect((await PATCH(request, context)).status).toBe(400);
  });

  it("returns 403 for a non-admin", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    const { request, context } = patchRequest(
      tournament.id,
      { format: "SINGLES", title: "Nope" },
      memberships[1].token,
    );

    expect((await PATCH(request, context)).status).toBe(403);
  });

  it("returns 409 once the tournament is no longer ENROLLING", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    await prisma.tournament.update({
      where: { id: tournament.id },
      data: { status: "ACTIVE" },
    });
    const { request, context } = patchRequest(
      tournament.id,
      { format: "SINGLES", title: "Too late" },
      memberships[0].token,
    );

    expect((await PATCH(request, context)).status).toBe(409);
  });

  it("returns 401 when unauthenticated and 404 for an unknown tournament", async () => {
    const { tournament, memberships } = await buildClubWithTournament();
    const anon = patchRequest(tournament.id, { format: "SINGLES" });
    expect((await PATCH(anon.request, anon.context)).status).toBe(401);

    const missing = patchRequest(
      "nope",
      { format: "SINGLES" },
      memberships[0].token,
    );
    expect((await PATCH(missing.request, missing.context)).status).toBe(404);
  });
});
