import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { PATCH } from "./route";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Knockout Route Club", inviteCode: `CODE${Math.random()}` },
  });
  type Person = Awaited<ReturnType<typeof signUpAndLogin>> & {
    membership: { id: string };
  };
  const people: Person[] = [];
  for (let i = 0; i < 4; i++) {
    const { user, token } = await signUpAndLogin({ name: `Player ${i}` });
    const membership = await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
      },
    });
    people.push({ user, token, membership });
  }
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: people[0].user.id,
    format: "SINGLES",
    memberIds: people.map((p) => p.membership.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 2,
    bestOf3: false,
  });
  const setFormat = (body: unknown, token?: string, id = tournament.id) =>
    PATCH(
      jsonRequest(`http://localhost/api/tournaments/${id}/knockout-format`, {
        method: "PATCH",
        body,
        token,
      }),
      { params: Promise.resolve({ tournamentId: id }) },
    );
  return { people, tournament, setFormat };
}

describe("PATCH /api/tournaments/:id/knockout-format", () => {
  it("switches a running tournament's knockout to best of 3 for a club admin", async () => {
    const { people, tournament, setFormat } = await setup();

    const response = await setFormat({ knockoutBestOf3: true }, people[0].token);

    expect(response.status).toBe(200);
    expect((await response.json()).tournament.knockoutBestOf3).toBe(true);
    const saved = await prisma.tournament.findUniqueOrThrow({ where: { id: tournament.id } });
    expect(saved.knockoutBestOf3).toBe(true);
    expect(saved.bestOf3).toBe(false);
  });

  it("needs a session", async () => {
    const { setFormat } = await setup();
    expect((await setFormat({ knockoutBestOf3: true })).status).toBe(401);
  });

  it("is forbidden for a member who is not an admin", async () => {
    const { people, setFormat } = await setup();
    expect((await setFormat({ knockoutBestOf3: true }, people[1].token)).status).toBe(403);
  });

  it("rejects a body without the setting", async () => {
    const { people, setFormat } = await setup();
    expect((await setFormat({}, people[0].token)).status).toBe(400);
  });

  it("is 404 for an unknown tournament", async () => {
    const { people, setFormat } = await setup();
    expect((await setFormat({ knockoutBestOf3: true }, people[0].token, "nope")).status).toBe(404);
  });
});
