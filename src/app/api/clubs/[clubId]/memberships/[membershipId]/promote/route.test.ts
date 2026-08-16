import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function promoteRequest(
  clubId: string,
  membershipId: string,
  opts: { token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/clubs/${clubId}/memberships/${membershipId}/promote`,
      { body: {}, token: opts.token },
    ),
    context: { params: Promise.resolve({ clubId, membershipId }) },
  };
}

async function buildClubWithAdminAndActiveMember() {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const { user: adminUser, token: adminToken } = await signUpAndLogin();
  await prisma.membership.create({
    data: {
      userId: adminUser.id,
      clubId: club.id,
      role: "ADMIN",
      status: "ACTIVE",
      skillLevel: 3,
    },
  });
  const { user: memberUser, token: memberToken } = await signUpAndLogin();
  const memberMembership = await prisma.membership.create({
    data: {
      userId: memberUser.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: 3,
    },
  });
  return { club, adminToken, memberToken, memberMembership };
}

describe("POST /api/clubs/:clubId/memberships/:membershipId/promote", () => {
  it("promotes an active member to admin when requested by an admin", async () => {
    const { club, adminToken, memberMembership } =
      await buildClubWithAdminAndActiveMember();

    const { request, context } = promoteRequest(club.id, memberMembership.id, {
      token: adminToken,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership.role).toBe("ADMIN");
  });

  it("returns 403 when the requester is not an admin", async () => {
    const { club, memberToken, memberMembership } =
      await buildClubWithAdminAndActiveMember();

    const { request, context } = promoteRequest(club.id, memberMembership.id, {
      token: memberToken,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 when there is no session", async () => {
    const { club, memberMembership } = await buildClubWithAdminAndActiveMember();

    const { request, context } = promoteRequest(club.id, memberMembership.id, {});
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
