import { describe, expect, it } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";
import { createTournament, previewPairing } from "@/server/tournaments/tournamentService";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const skills = [5, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 1];
  const members = [];
  for (const [i, skill] of skills.entries()) {
    const { user, token } = await signUpAndLogin();
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel: skill,
        selfSkillLevel: skill,
      },
    });
    members.push({ ...membership, token });
  }
  const tournament = await createTournament({
    clubId: club.id,
    format: "DOUBLES",
    requestedByUserId: members[0].userId,
  });
  await prisma.enrollment.createMany({
    data: members.map((m) => ({ tournamentId: tournament.id, membershipId: m.id })),
  });
  const preview = await previewPairing({
    tournamentId: tournament.id,
    requestedByUserId: members[0].userId,
  });
  return { tournament, members, preview };
}

const call = (id: string, body: unknown, token?: string) =>
  POST(jsonRequest(`http://localhost/api/tournaments/${id}/reshuffle`, { body, token }), {
    params: Promise.resolve({ tournamentId: id }),
  });

describe("POST /api/tournaments/:id/reshuffle", () => {
  it("returns another pairing and logs it", async () => {
    const { tournament, members, preview } = await setup();
    const response = await call(
      tournament.id,
      {
        groups: preview.groups.map((g) => g.members.map((m) => m.membershipId)),
        seed: preview.seed,
        refill: preview.refill,
        shownKeys: preview.shownKeys,
      },
      members[0].token,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.groups).toHaveLength(6);
    expect(body.shownKeys.length).toBeGreaterThan(preview.shownKeys.length);
    expect(await prisma.pairingReshuffleLog.count({ where: { tournamentId: tournament.id } })).toBe(1);
  });

  it("rejects non-admins, bad bodies and groups that don't cover the roster", async () => {
    const { tournament, members, preview } = await setup();
    const groups = preview.groups.map((g) => g.members.map((m) => m.membershipId));
    expect((await call(tournament.id, { groups, seed: 1 }, members[1].token)).status).toBe(403);
    expect((await call(tournament.id, { nope: true }, members[0].token)).status).toBe(400);
    expect((await call(tournament.id, { groups: groups.slice(1), seed: 1 }, members[0].token)).status).toBe(400);
    expect((await call(tournament.id, { groups, seed: 1 })).status).toBe(401);
  });
});
