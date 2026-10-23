import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { createAndFinalizeTournament } from "@/server/tournaments/testHelpers";
import { createTournament } from "@/server/tournaments/tournamentService";
import { listClubsForUser } from "@/server/membership/membershipService";
import { GET as getEnrollments } from "./tournaments/[tournamentId]/enrollments/route";
import { GET as getLive } from "./matches/[matchId]/live/route";
import { GET as getCourts } from "./clubs/[clubId]/courts/route";

/** A club with an admin and three active members, plus outsiders of each kind. */
async function setup() {
  const club = await prisma.club.create({
    data: { name: "Reads Club", inviteCode: `CODE${Math.random()}` },
  });

  const people = [];
  for (let i = 0; i < 4; i++) {
    const { user, token } = await signUpAndLogin({ name: `Member ${i}` });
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

  const outsider = await signUpAndLogin({ name: "Outsider" });
  const removed = await signUpAndLogin({ name: "Removed" });
  await prisma.membership.create({
    data: { userId: removed.user.id, clubId: club.id, status: "REMOVED" },
  });
  const pending = await signUpAndLogin({ name: "Pending" });
  await prisma.membership.create({
    data: { userId: pending.user.id, clubId: club.id, status: "PENDING" },
  });

  return { club, people, outsider, removed, pending };
}

const get = (url: string, token?: string) =>
  jsonRequest(url, { method: "GET", token });

describe("GET /api/tournaments/:id/enrollments", () => {
  async function enrolling() {
    const ctx = await setup();
    const tournament = await createTournament({
      clubId: ctx.club.id,
      requestedByUserId: ctx.people[0].user.id,
      format: "SINGLES",
    });
    const call = (token?: string) =>
      getEnrollments(get("http://localhost/x", token), {
        params: Promise.resolve({ tournamentId: tournament.id }),
      });
    return { ...ctx, call, tournament };
  }

  it("needs a session", async () => {
    const { call } = await enrolling();
    expect((await call()).status).toBe(401);
  });

  it("returns the list to club members", async () => {
    const { call, people } = await enrolling();
    const response = await call(people[1].token);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ enrollments: [] });
  });

  it("refuses people outside the club, removed members and pending members", async () => {
    const { call, outsider, removed, pending } = await enrolling();
    expect((await call(outsider.token)).status).toBe(403);
    expect((await call(removed.token)).status).toBe(403);
    expect((await call(pending.token)).status).toBe(403);
  });

  it("404s an unknown tournament", async () => {
    const { people } = await enrolling();
    const response = await getEnrollments(get("http://localhost/x", people[0].token), {
      params: Promise.resolve({ tournamentId: "nope" }),
    });
    expect(response.status).toBe(404);
  });
});

describe("GET /api/matches/:id/live", () => {
  async function liveMatch() {
    const ctx = await setup();
    const tournament = await createAndFinalizeTournament({
      clubId: ctx.club.id,
      requestedByUserId: ctx.people[0].user.id,
      format: "SINGLES",
      memberIds: ctx.people.map((p) => p.membership.id),
    });
    const call = (token?: string) =>
      getLive(get("http://localhost/x", token), {
        params: Promise.resolve({ matchId: tournament.matches[0].id }),
      });
    return { ...ctx, call };
  }

  it("needs a session", async () => {
    const { call } = await liveMatch();
    expect((await call()).status).toBe(401);
  });

  it("shows the match to club members", async () => {
    const { call, people } = await liveMatch();
    const response = await call(people[2].token);
    expect(response.status).toBe(200);
    expect((await response.json()).live).toBeDefined();
  });

  it("refuses people outside the club and removed members", async () => {
    const { call, outsider, removed } = await liveMatch();
    expect((await call(outsider.token)).status).toBe(403);
    expect((await call(removed.token)).status).toBe(403);
  });
});

describe("GET /api/clubs/:id/courts", () => {
  it("is for active club members only", async () => {
    const { club, people, outsider, removed, pending } = await setup();
    const call = (token?: string) =>
      getCourts(get("http://localhost/x", token), {
        params: Promise.resolve({ clubId: club.id }),
      });

    expect((await call()).status).toBe(401);
    expect((await call(people[1].token)).status).toBe(200);
    expect((await call(outsider.token)).status).toBe(403);
    expect((await call(removed.token)).status).toBe(403);
    expect((await call(pending.token)).status).toBe(403);
  });
});

describe("listClubsForUser (GET /api/clubs)", () => {
  it("includes the invite code for admins only", async () => {
    const { club, people, pending } = await setup();

    const [asAdmin] = await listClubsForUser(people[0].user.id);
    expect(asAdmin.inviteCode).toBe(club.inviteCode);

    const [asMember] = await listClubsForUser(people[1].user.id);
    expect(asMember).not.toHaveProperty("inviteCode");
    expect(asMember.name).toBe("Reads Club");

    const [asPending] = await listClubsForUser(pending.user.id);
    expect(asPending).not.toHaveProperty("inviteCode");
  });
});
