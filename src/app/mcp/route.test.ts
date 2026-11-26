import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUpAndLogin, jsonRequest } from "@/test/requestHelpers";
import { connectAgent, mcpRequest } from "@/test/mcpHelpers";
import { revokeToken } from "@/server/mcp/oauth";
import { allTools } from "@/server/mcp/server";
import { createTournament } from "@/server/tournaments/tournamentService";
import { GET as listClubsApi } from "@/app/api/clubs/route";
import { GET as getMcp, POST } from "./route";

type Person = Awaited<ReturnType<typeof signUpAndLogin>>;

async function makeClub(name: string, adminName: string, memberCount = 3) {
  const club = await prisma.club.create({
    data: { name, inviteCode: `INV${Math.random().toString(36).slice(2, 10)}` },
  });
  const people: (Person & { membershipId: string })[] = [];
  for (let i = 0; i <= memberCount; i++) {
    const person = await signUpAndLogin({
      name: i === 0 ? adminName : `${name} member ${i}`,
    });
    const membership = await prisma.membership.create({
      data: {
        userId: person.user.id,
        clubId: club.id,
        role: i === 0 ? "ADMIN" : "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
        selfSkillLevel: 3,
      },
    });
    people.push({ ...person, membershipId: membership.id });
  }
  return { club, admin: people[0], members: people.slice(1) };
}

async function rpc(token: string | undefined, method: string, params: unknown) {
  const response = await POST(mcpRequest(method, params, { token }));
  return { status: response.status, response, body: await response.json() };
}

type CallResult = { isError?: boolean; text: string; data: unknown };

async function call(
  token: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<CallResult> {
  const { body } = await rpc(token, "tools/call", { name, arguments: args });
  if (body.error) {
    return { isError: true, text: String(body.error.message), data: null };
  }
  const text = body.result.content[0].text as string;
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    // plain-text result
  }
  return { isError: body.result.isError, text, data };
}

async function toolNames(token: string): Promise<string[]> {
  const { body } = await rpc(token, "tools/list", {});
  return body.result.tools.map((t: { name: string }) => t.name);
}

async function world() {
  const a = await makeClub("Alpha", "Alice Admin");
  const b = await makeClub("Beta", "Bob Admin");
  const outsider = await signUpAndLogin({ name: "Olive Outsider" });
  return {
    a,
    b,
    outsider,
    alice: await connectAgent(a.admin.user.id),
    maya: await connectAgent(a.members[0].user.id), // ordinary member of Alpha
    bob: await connectAgent(b.admin.user.id),
    olive: await connectAgent(outsider.user.id),
  };
}

describe("POST /mcp authentication", () => {
  it("answers 401 with the discovery hint when there is no token", async () => {
    const { status, response } = await rpc(undefined, "tools/list", {});
    expect(status).toBe(401);
    const challenge = response.headers.get("www-authenticate") ?? "";
    expect(challenge).toContain("Bearer");
    expect(challenge).toContain(
      'resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
    );
    expect(challenge).not.toContain("invalid_token");
  });

  it("answers 401 invalid_token for a bad, revoked or session-cookie credential", async () => {
    const { user, token: sessionToken } = await signUpAndLogin();
    const bad = await rpc("not-a-token", "tools/list", {});
    expect(bad.status).toBe(401);
    expect(bad.response.headers.get("www-authenticate")).toContain("invalid_token");

    // A browser login session token is not an MCP credential.
    expect((await rpc(sessionToken, "tools/list", {})).status).toBe(401);

    const tokens = await connectAgent(user.id);
    expect((await rpc(tokens.access_token, "tools/list", {})).status).toBe(200);
    await revokeToken({ token: tokens.access_token, clientId: tokens.clientId });
    expect((await rpc(tokens.access_token, "tools/list", {})).status).toBe(401);
  });

  it("has no server-initiated stream (stateless)", async () => {
    expect((await getMcp()).status).toBe(405);
  });

  it("does not let an MCP bearer token into the public REST API", async () => {
    const { user } = await signUpAndLogin();
    const tokens = await connectAgent(user.id);
    const response = await listClubsApi(
      new Request("http://localhost/api/clubs", {
        headers: { authorization: `Bearer ${tokens.access_token}` },
      }),
    );
    expect(response.status).toBe(401);
  });
});

describe("tool catalogue and scopes", () => {
  it("has unique tool names, each with a description", () => {
    const names = allTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const tool of allTools) expect(tool.description.length).toBeGreaterThan(10);
  });

  it("lists every tool for read+write, and only read tools for read", async () => {
    const { user } = await signUpAndLogin();
    const full = await connectAgent(user.id);
    const readOnly = await connectAgent(user.id, { scopes: ["read"] });

    expect((await toolNames(full.access_token)).sort()).toEqual(
      allTools.map((t) => t.name).sort(),
    );

    const readNames = await toolNames(readOnly.access_token);
    expect(readNames.sort()).toEqual(
      allTools
        .filter((t) => t.access === "read")
        .map((t) => t.name)
        .sort(),
    );
    expect(readNames).toContain("get_me");
    expect(readNames).not.toContain("record_game");
    expect(readNames).not.toContain("create_club");
  });

  it("refuses to run a write tool on a read-only token", async () => {
    const { user } = await signUpAndLogin();
    const readOnly = await connectAgent(user.id, { scopes: ["read"] });
    const result = await call(readOnly.access_token, "create_club", { name: "Nope" });
    expect(result.isError).toBe(true);
    expect(await prisma.club.count()).toBe(0);
  });

  it("never exposes sign-in, account, or irreversible club tools", () => {
    const names = allTools.map((t) => t.name);
    for (const banned of [
      "login",
      "signup",
      "update_profile",
      "delete_club",
      "leave_club",
      "regenerate_invite_code",
      "promote_member",
      "remove_member",
      "cancel_tournament",
    ]) {
      expect(names).not.toContain(banned);
    }
  });
});

describe("tools act as the user and only see their data", () => {
  it("get_me lists only the caller's clubs", async () => {
    const { alice, maya, olive, b } = await world();
    const aliceMe = await call(alice.access_token, "get_me");
    expect(
      (aliceMe.data as { clubs: { name: string }[] }).clubs.map((c) => c.name),
    ).toEqual(["Alpha"]);
    expect(
      (await call(olive.access_token, "get_me")).data as { clubs: unknown[] },
    ).toMatchObject({ clubs: [] });

    // An ordinary member is not handed the invite code.
    const mayaMe = (await call(maya.access_token, "get_me")).data as {
      clubs: { inviteCode?: string }[];
    };
    expect(mayaMe.clubs[0].inviteCode).toBeUndefined();
    expect(b.club.inviteCode).toBeTruthy();
  });

  it("reads of another club look like they don't exist", async () => {
    const { a, b, alice, olive } = await world();
    const tournament = await createTournament({
      clubId: b.club.id,
      requestedByUserId: b.admin.user.id,
      format: "SINGLES",
    });

    const attempts: [string, Record<string, unknown>][] = [
      ["get_club", { clubId: b.club.id }],
      ["list_tournaments", { clubId: b.club.id }],
      ["get_tournament", { tournamentId: tournament.id }],
      ["get_club_leaderboard", { clubId: b.club.id }],
      ["get_court_schedule", { clubId: b.club.id }],
      ["list_my_matches", { clubId: b.club.id }],
    ];
    for (const token of [alice.access_token, olive.access_token]) {
      for (const [name, args] of attempts) {
        const result = await call(token, name, args);
        expect(result.isError, `${name} must be refused`).toBe(true);
        expect(result.text).toMatch(/^404/);
      }
    }

    // A tournament that doesn't exist reads identically (no id probing).
    const missing = await call(alice.access_token, "get_tournament", {
      tournamentId: "does-not-exist",
    });
    const foreign = await call(alice.access_token, "get_tournament", {
      tournamentId: tournament.id,
    });
    expect(missing.text).toBe(foreign.text);

    // Their own club is fine.
    expect((await call(alice.access_token, "get_club", { clubId: a.club.id })).isError)
      .toBeFalsy();
  });

  it("a removed or pending member sees nothing of the club", async () => {
    const { a } = await world();
    const pending = await signUpAndLogin({ name: "Pending Pat" });
    await prisma.membership.create({
      data: { userId: pending.user.id, clubId: a.club.id, status: "PENDING" },
    });
    const removed = await signUpAndLogin({ name: "Removed Rex" });
    await prisma.membership.create({
      data: { userId: removed.user.id, clubId: a.club.id, status: "REMOVED" },
    });
    for (const person of [pending, removed]) {
      const tokens = await connectAgent(person.user.id);
      const result = await call(tokens.access_token, "get_club", { clubId: a.club.id });
      expect(result.isError).toBe(true);
    }
  });

  it("shows the invite code and skill breakdown to admins only", async () => {
    const { a, alice, maya } = await world();
    type Club = {
      inviteCode?: string;
      members: { skillOverride?: number | null }[];
    };
    const asAdmin = (await call(alice.access_token, "get_club", { clubId: a.club.id }))
      .data as Club;
    const asMember = (await call(maya.access_token, "get_club", { clubId: a.club.id }))
      .data as Club;
    expect(asAdmin.inviteCode).toBe(a.club.inviteCode);
    expect("skillOverride" in asAdmin.members[0]).toBe(true);
    expect(asMember.inviteCode).toBeUndefined();
    expect("skillOverride" in asMember.members[0]).toBe(false);
    expect(JSON.stringify(asMember)).not.toContain("@example.com");
  });

  it("does not return emails or password hashes anywhere in a club read", async () => {
    const { a, alice } = await world();
    const text = (await call(alice.access_token, "get_club", { clubId: a.club.id })).text;
    expect(text).not.toContain("@example.com");
    expect(text.toLowerCase()).not.toContain("password");
  });
});

describe("existing role rules still apply through the tools", () => {
  it("lets an admin add a court and refuses an ordinary member", async () => {
    const { a, alice, maya } = await world();
    const denied = await call(maya.access_token, "add_court", {
      clubId: a.club.id,
      label: "Court 1",
    });
    expect(denied.isError).toBe(true);
    expect(denied.text).toMatch(/^403/);
    expect(await prisma.court.count()).toBe(0);

    const added = await call(alice.access_token, "add_court", {
      clubId: a.club.id,
      label: "Court 1",
    });
    expect(added.isError).toBeFalsy();
    expect(await prisma.court.count()).toBe(1);

    const courts = await call(maya.access_token, "list_courts", { clubId: a.club.id });
    expect(courts.text).toContain("Court 1");
  });

  it("refuses an admin of one club acting on another", async () => {
    const { a, bob } = await world();
    const result = await call(bob.access_token, "add_court", {
      clubId: a.club.id,
      label: "Sneaky",
    });
    expect(result.isError).toBe(true);
    expect(await prisma.court.count()).toBe(0);
  });

  it("creates tournaments for admins only, and enrolls through the real route", async () => {
    const { a, alice, maya, olive } = await world();

    const denied = await call(maya.access_token, "create_tournament", {
      clubId: a.club.id,
      format: "SINGLES",
    });
    expect(denied.isError).toBe(true);
    expect(denied.text).toMatch(/^403/);

    const created = await call(alice.access_token, "create_tournament", {
      clubId: a.club.id,
      format: "SINGLES",
      title: "Friday Smash",
    });
    expect(created.isError).toBeFalsy();
    const tournamentId = (created.data as { tournament: { id: string } }).tournament.id;

    const enrolled = await call(maya.access_token, "enroll_in_tournament", { tournamentId });
    expect(enrolled.isError).toBeFalsy();
    expect(await prisma.enrollment.count()).toBe(1);

    // Outsiders can neither read nor enroll.
    const outsiderEnroll = await call(olive.access_token, "enroll_in_tournament", {
      tournamentId,
    });
    expect(outsiderEnroll.isError).toBe(true);
    expect(await prisma.enrollment.count()).toBe(1);

    const roster = await call(maya.access_token, "list_tournament_enrollments", {
      tournamentId,
    });
    expect(roster.text).toContain("Alpha member 1");
    expect(
      (await call(olive.access_token, "list_tournament_enrollments", { tournamentId }))
        .isError,
    ).toBe(true);
  });

  it("scores a match through the tools with the route's own validation", async () => {
    const { a, alice, maya } = await world();
    const all = [a.admin, ...a.members];
    const tournament = await createTournament({
      clubId: a.club.id,
      requestedByUserId: a.admin.user.id,
      format: "SINGLES",
    });
    for (const person of all) {
      await prisma.enrollment.create({
        data: { tournamentId: tournament.id, membershipId: person.membershipId },
      });
    }
    const finalized = await call(alice.access_token, "finalize_tournament", {
      tournamentId: tournament.id,
    });
    expect(finalized.isError).toBeFalsy();

    const detail = (await call(maya.access_token, "get_tournament", {
      tournamentId: tournament.id,
    })).data as { matches: { id: string; entrantBId: string | null }[] };
    const match = detail.matches.find((m) => m.entrantBId)!;

    // Not a valid badminton score: the route's validation answers, not ours.
    const invalid = await call(alice.access_token, "record_match_result", {
      matchId: match.id,
      scoreA: 21,
      scoreB: 20,
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.text).toMatch(/^400/);

    const ok = await call(alice.access_token, "record_match_result", {
      matchId: match.id,
      scoreA: 21,
      scoreB: 15,
    });
    expect(ok.isError).toBeFalsy();
    expect((await prisma.match.findUniqueOrThrow({ where: { id: match.id } })).winnerId)
      .not.toBeNull();
  });

  it("keeps a non-participant, non-admin from scoring someone else's match", async () => {
    const { a, alice, olive } = await world();
    const all = [a.admin, ...a.members];
    const tournament = await createTournament({
      clubId: a.club.id,
      requestedByUserId: a.admin.user.id,
      format: "SINGLES",
    });
    for (const person of all) {
      await prisma.enrollment.create({
        data: { tournamentId: tournament.id, membershipId: person.membershipId },
      });
    }
    await call(alice.access_token, "finalize_tournament", { tournamentId: tournament.id });
    const match = await prisma.match.findFirstOrThrow({
      where: { tournamentId: tournament.id, entrantBId: { not: null } },
    });

    const result = await call(olive.access_token, "record_match_result", {
      matchId: match.id,
      scoreA: 21,
      scoreB: 10,
    });
    expect(result.isError).toBe(true);
    expect(
      (await prisma.match.findUniqueOrThrow({ where: { id: match.id } })).winnerId,
    ).toBeNull();
  });
});

describe("the REST API is unchanged for browsers", () => {
  it("still authenticates with the session cookie", async () => {
    const { token } = await signUpAndLogin();
    const response = await listClubsApi(
      jsonRequest("http://localhost/api/clubs", { method: "GET", token }),
    );
    expect(response.status).toBe(200);
  });
});
