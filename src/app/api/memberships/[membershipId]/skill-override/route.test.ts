import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { jsonRequest } from "@/test/requestHelpers";
import { PATCH } from "../skill-level/route";
import { DELETE } from "./route";

function skillLevelRequest(
  membershipId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/memberships/${membershipId}/skill-level`,
      { method: "PATCH", ...opts },
    ),
    context: { params: Promise.resolve({ membershipId }) },
  };
}

function clearOverrideRequest(membershipId: string, opts: { token?: string }) {
  return {
    request: jsonRequest(
      `http://localhost/api/memberships/${membershipId}/skill-override`,
      { method: "DELETE", ...opts },
    ),
    context: { params: Promise.resolve({ membershipId }) },
  };
}

async function createClubWithAdminAndMember() {
  const club = await prisma.club.create({
    data: {
      name: "Override Route Club",
      inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    },
  });
  const admin = await signUp({
    email: `admin-${Math.random()}@example.com`,
    password: "password123",
    name: "Admin",
  });
  const member = await signUp({
    email: `member-${Math.random()}@example.com`,
    password: "password123",
    name: "Member",
  });
  await prisma.membership.create({
    data: {
      userId: admin.id,
      clubId: club.id,
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });
  const memberMembership = await prisma.membership.create({
    data: {
      userId: member.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });
  return {
    club,
    admin,
    member,
    memberMembership,
    adminToken: (await createSession(admin.id)).token,
    memberToken: (await createSession(member.id)).token,
  };
}

describe("skill-override API permissions", () => {
  it("an admin PATCH sets the override while the player's baseline stays intact", async () => {
    const { adminToken, memberMembership } = await createClubWithAdminAndMember();

    const patch = skillLevelRequest(memberMembership.id, {
      body: { skillLevel: 5 },
      token: adminToken,
    });
    const response = await PATCH(patch.request, patch.context);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership.skillLevel).toBe(5); // effective = override

    const after = await prisma.membership.findUniqueOrThrow({
      where: { id: memberMembership.id },
    });
    expect(after.skillOverride).toBe(5);
    expect(after.selfSkillLevel).toBe(3); // untouched
  });

  it("a player PATCH sets their self-assessment and never an override", async () => {
    const { member, memberToken, memberMembership } =
      await createClubWithAdminAndMember();

    const patch = skillLevelRequest(memberMembership.id, {
      body: { skillLevel: 2 },
      token: memberToken,
    });
    const response = await PATCH(patch.request, patch.context);
    expect(response.status).toBe(200);

    const after = await prisma.membership.findUniqueOrThrow({
      where: { id: memberMembership.id },
    });
    expect(after.selfSkillLevel).toBe(2);
    expect(after.skillOverride).toBeNull();
    expect(after.skillLevel).toBe(2);
    void member;
  });

  it("a player cannot clear an override through the player-facing endpoint", async () => {
    const { adminToken, memberToken, memberMembership } =
      await createClubWithAdminAndMember();
    // Admin sets an override first.
    const setPatch = skillLevelRequest(memberMembership.id, {
      body: { skillLevel: 5 },
      token: adminToken,
    });
    await PATCH(setPatch.request, setPatch.context);

    // The player tries the override-clear route directly.
    const del = clearOverrideRequest(memberMembership.id, { token: memberToken });
    const response = await DELETE(del.request, del.context);
    expect(response.status).toBe(403);

    const after = await prisma.membership.findUniqueOrThrow({
      where: { id: memberMembership.id },
    });
    expect(after.skillOverride).toBe(5); // override survives
  });

  it("a player's self-assessment change cannot replace an active override", async () => {
    const { adminToken, memberToken, memberMembership } =
      await createClubWithAdminAndMember();
    const setPatch = skillLevelRequest(memberMembership.id, {
      body: { skillLevel: 5 },
      token: adminToken,
    });
    await PATCH(setPatch.request, setPatch.context);

    // The player edits their own skill-level via the normal route.
    const selfPatch = skillLevelRequest(memberMembership.id, {
      body: { skillLevel: 1 },
      token: memberToken,
    });
    const response = await PATCH(selfPatch.request, selfPatch.context);
    expect(response.status).toBe(200);

    const after = await prisma.membership.findUniqueOrThrow({
      where: { id: memberMembership.id },
    });
    expect(after.selfSkillLevel).toBe(1); // baseline changed…
    expect(after.skillOverride).toBe(5); // …but the override still wins
    expect(after.skillLevel).toBe(5);
  });

  it("an admin can clear the override, returning to the calculated level", async () => {
    const { adminToken, memberMembership } = await createClubWithAdminAndMember();
    const setPatch = skillLevelRequest(memberMembership.id, {
      body: { skillLevel: 5 },
      token: adminToken,
    });
    await PATCH(setPatch.request, setPatch.context);

    const del = clearOverrideRequest(memberMembership.id, { token: adminToken });
    const response = await DELETE(del.request, del.context);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership.skillLevel).toBe(3); // back to calculated
  });

  it("requires a session", async () => {
    const { memberMembership } = await createClubWithAdminAndMember();
    const del = clearOverrideRequest(memberMembership.id, {});
    const response = await DELETE(del.request, del.context);
    expect(response.status).toBe(401);
  });
});
