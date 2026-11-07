import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { addCourt, assignMatchCourt } from "@/server/clubs/courtService";
import { getCourtSchedule } from "@/server/clubs/courtSchedule";
import { PATCH } from "./route";

async function setup() {
  const club = await prisma.club.create({
    data: { name: "Queue Route Club", inviteCode: `CODE${Math.random()}` },
  });
  type Person = Awaited<ReturnType<typeof signUpAndLogin>> & { membership: { id: string } };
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
  const adminId = people[0].user.id;
  const tournament = await createAndFinalizeTournament({
    clubId: club.id,
    requestedByUserId: adminId,
    format: "SINGLES",
    memberIds: people.map((p) => p.membership.id),
    structure: "GROUP_KNOCKOUT",
    knockoutCutoff: 4,
    bestOf3: false,
  });
  const court = await addCourt({ clubId: club.id, requestedByUserId: adminId });
  const [first] = tournament.matches.filter((m) => m.round === 1);
  const [second] = tournament.matches.filter((m) => m.round === 2);
  const [third] = tournament.matches.filter((m) => m.round === 3);
  const queued = [first, second, third];
  for (const match of queued) {
    await assignMatchCourt({ matchId: match.id, requestedByUserId: adminId, courtId: court.id });
  }
  const unassigned = tournament.matches.find(
    (match) => !queued.some((queuedMatch) => queuedMatch.id === match.id),
  )!;
  const send = (matchId: string, body: unknown, token?: string) =>
    PATCH(
      jsonRequest(`http://localhost/api/matches/${matchId}/queue`, { method: "PATCH", body, token }),
      { params: Promise.resolve({ matchId }) },
    );
  const order = async () =>
    (await getCourtSchedule(club.id)).queues
      .find((queue) => queue.courtId === court.id)!
      .entries.map((entry) => entry.matchId);
  return { club, people, first, second, third, unassigned, send, order };
}

describe("PATCH /api/matches/:id/queue", () => {
  it("moves a match up its court's queue for a club admin", async () => {
    const { people, first, second, third, send, order } = await setup();

    const response = await send(third.id, { move: "up" }, people[0].token);

    expect(response.status).toBe(200);
    expect(await order()).toEqual([first.id, third.id, second.id]);
  });

  it("brings a match to next", async () => {
    const { people, first, second, third, send, order } = await setup();

    const response = await send(third.id, { move: "next" }, people[0].token);

    expect(response.status).toBe(200);
    expect(await order()).toEqual([first.id, third.id, second.id]);
  });

  it("needs a session", async () => {
    const { third, send } = await setup();
    expect((await send(third.id, { move: "up" })).status).toBe(401);
  });

  it("is forbidden for a member who is not an admin", async () => {
    const { people, third, send, order, first, second } = await setup();

    expect((await send(third.id, { move: "up" }, people[1].token)).status).toBe(403);
    expect(await order()).toEqual([first.id, second.id, third.id]);
  });

  it("rejects an unknown move", async () => {
    const { people, third, send } = await setup();
    expect((await send(third.id, { move: "sideways" }, people[0].token)).status).toBe(400);
  });

  it("is 404 for an unknown match", async () => {
    const { people, send } = await setup();
    expect((await send("nope", { move: "up" }, people[0].token)).status).toBe(404);
  });

  it("is 409 for a match that is not on a court", async () => {
    const { people, unassigned, send } = await setup();
    expect((await send(unassigned.id, { move: "up" }, people[0].token)).status).toBe(409);
  });
});
