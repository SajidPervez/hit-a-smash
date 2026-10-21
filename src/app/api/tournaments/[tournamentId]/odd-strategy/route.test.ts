import { describe, expect, it } from "vitest";
import { PUT } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createTournament } from "@/server/tournaments/tournamentService";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const members = [];
  for (let i = 0; i < 5; i++) {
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
    members.push({ ...membership, token });
  }
  const tournament = await createTournament({
    clubId: club.id,
    format: "DOUBLES",
    requestedByUserId: members[0].userId,
  });
  return { tournament, members };
}

const call = (id: string, body: unknown, token?: string) =>
  PUT(jsonRequest(`http://localhost/api/tournaments/${id}/odd-strategy`, { method: "PUT", body, token }), {
    params: Promise.resolve({ tournamentId: id }),
  });

describe("PUT /api/tournaments/:id/odd-strategy", () => {
  it("lets an admin store the choice", async () => {
    const { tournament, members } = await setup();
    const response = await call(tournament.id, { strategy: "RESERVE" }, members[0].token);
    expect(response.status).toBe(200);
    expect((await prisma.tournament.findUnique({ where: { id: tournament.id } }))!.oddPlayerStrategy).toBe("RESERVE");
  });

  it("accepts the rotating trio strategy", async () => {
    const { tournament, members } = await setup();
    expect((await call(tournament.id, { strategy: "TRIO" }, members[0].token)).status).toBe(200);
    expect((await prisma.tournament.findUnique({ where: { id: tournament.id } }))!.oddPlayerStrategy).toBe("TRIO");
  });

  it("rejects an unknown strategy, non-admins, and unauthenticated calls", async () => {
    const { tournament, members } = await setup();
    expect((await call(tournament.id, { strategy: "BOGUS" }, members[0].token)).status).toBe(400);
    expect((await call(tournament.id, { strategy: "WAIT" }, members[1].token)).status).toBe(403);
    expect((await call(tournament.id, { strategy: "WAIT" })).status).toBe(401);
  });

  it("returns 409 once the tournament has started", async () => {
    const { tournament, members } = await setup();
    await prisma.tournament.update({ where: { id: tournament.id }, data: { status: "ACTIVE" } });
    expect((await call(tournament.id, { strategy: "WAIT" }, members[0].token)).status).toBe(409);
  });
});
