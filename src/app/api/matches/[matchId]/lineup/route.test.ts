import { describe, expect, it } from "vitest";
import { PUT } from "./route";
import { DELETE, POST } from "../substitution/route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import {
  createTournament,
  finalizeTournament,
  setOddPlayerStrategy,
} from "@/server/tournaments/tournamentService";
import { enrollMember } from "@/server/tournaments/enrollmentService";

async function setup(strategy: "TRIO" | "RESERVE") {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const members = [];
  for (let i = 0; i < 7; i++) {
    const { user, token } = await signUpAndLogin();
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel: 1 + (i % 5),
        selfSkillLevel: 1 + (i % 5),
      },
    });
    members.push({ ...membership, token });
  }
  const adminId = members[0].userId;
  const t = await createTournament({ clubId: club.id, requestedByUserId: adminId, format: "DOUBLES" });
  for (const m of members) {
    await enrollMember({ tournamentId: t.id, requestedByUserId: adminId, targetMembershipId: m.id });
  }
  await setOddPlayerStrategy({ tournamentId: t.id, requestedByUserId: adminId, strategy });
  const done = await finalizeTournament({ tournamentId: t.id, requestedByUserId: adminId });
  return { done, members };
}

const ctx = (matchId: string) => ({ params: Promise.resolve({ matchId }) });

describe("PUT /api/matches/:id/lineup", () => {
  it("lets an admin pick which two trio members play", async () => {
    const { done, members } = await setup("TRIO");
    const trio = done.entrants.find((e) => e.members.length === 3)!;
    const match = done.matches.find((m) => m.entrantAId === trio.id || m.entrantBId === trio.id)!;
    const ids = trio.members.slice(0, 2).map((m) => m.membershipId);

    const ok = await PUT(
      jsonRequest(`http://localhost/api/matches/${match.id}/lineup`, {
        method: "PUT",
        body: { entrantId: trio.id, membershipIds: ids },
        token: members[0].token,
      }),
      ctx(match.id),
    );
    expect(ok.status).toBe(200);

    const forbidden = await PUT(
      jsonRequest(`http://localhost/api/matches/${match.id}/lineup`, {
        method: "PUT",
        body: { entrantId: trio.id, membershipIds: ids },
        token: members[1].token,
      }),
      ctx(match.id),
    );
    expect(forbidden.status).toBe(403);

    const bad = await PUT(
      jsonRequest(`http://localhost/api/matches/${match.id}/lineup`, {
        method: "PUT",
        body: { entrantId: trio.id, membershipIds: ["x", "y"] },
        token: members[0].token,
      }),
      ctx(match.id),
    );
    expect(bad.status).toBe(400);

    const anon = await PUT(
      jsonRequest(`http://localhost/api/matches/${match.id}/lineup`, {
        method: "PUT",
        body: { entrantId: trio.id, membershipIds: ids },
      }),
      ctx(match.id),
    );
    expect(anon.status).toBe(401);
  });
});

describe("reserve substitution routes", () => {
  it("substitutes the reserve, then undoes it", async () => {
    const { done, members } = await setup("RESERVE");
    const match = done.matches.find((m) => m.entrantBId !== null)!;
    const entrant = done.entrants.find((e) => e.id === match.entrantAId)!;
    const url = `http://localhost/api/matches/${match.id}/substitution`;

    const sub = await POST(
      jsonRequest(url, {
        body: { entrantId: entrant.id, outMembershipId: entrant.members[0].membershipId },
        token: members[0].token,
      }),
      ctx(match.id),
    );
    expect(sub.status).toBe(200);
    expect(await prisma.matchSubstitution.count({ where: { matchId: match.id } })).toBe(1);

    const undo = await DELETE(
      jsonRequest(url, {
        method: "DELETE",
        body: { entrantId: entrant.id },
        token: members[0].token,
      }),
      ctx(match.id),
    );
    expect(undo.status).toBe(200);
    expect(await prisma.matchSubstitution.count({ where: { matchId: match.id } })).toBe(0);
  });

  it("returns 409 when the tournament has no reserve", async () => {
    const { done, members } = await setup("TRIO");
    const match = done.matches.find((m) => m.entrantBId !== null)!;
    const entrant = done.entrants.find((e) => e.id === match.entrantAId)!;
    const response = await POST(
      jsonRequest(`http://localhost/api/matches/${match.id}/substitution`, {
        body: { entrantId: entrant.id, outMembershipId: entrant.members[0].membershipId },
        token: members[0].token,
      }),
      ctx(match.id),
    );
    expect(response.status).toBe(409);
  });
});
