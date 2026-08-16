import { describe, it, expect } from "vitest";
import { DELETE } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function removeRequest(
  clubId: string,
  membershipId: string,
  opts: { token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/clubs/${clubId}/memberships/${membershipId}`,
      { method: "DELETE", body: undefined, token: opts.token },
    ),
    context: { params: Promise.resolve({ clubId, membershipId }) },
  };
}

async function buildClubWithAdminAndMember() {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const { user: adminUser, token: adminToken } = await signUpAndLogin();
  const adminMembership = await prisma.membership.create({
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
  return { club, adminToken, memberToken, adminMembership, memberMembership };
}

describe("DELETE /api/clubs/:clubId/memberships/:membershipId", () => {
  it("removes the member when requested by an admin", async () => {
    const { club, adminToken, memberMembership } =
      await buildClubWithAdminAndMember();

    const { request, context } = removeRequest(club.id, memberMembership.id, {
      token: adminToken,
    });
    const response = await DELETE(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership.status).toBe("REMOVED");
  });

  it("returns 403 when the requester is not an admin", async () => {
    const { club, memberToken, memberMembership } =
      await buildClubWithAdminAndMember();

    const { request, context } = removeRequest(club.id, memberMembership.id, {
      token: memberToken,
    });
    const response = await DELETE(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 409 when trying to remove an admin", async () => {
    const { club, adminToken, adminMembership } =
      await buildClubWithAdminAndMember();

    const { request, context } = removeRequest(club.id, adminMembership.id, {
      token: adminToken,
    });
    const response = await DELETE(request, context);

    expect(response.status).toBe(409);
  });

  it("returns 401 when there is no session", async () => {
    const { club, memberMembership } = await buildClubWithAdminAndMember();

    const { request, context } = removeRequest(club.id, memberMembership.id, {});
    const response = await DELETE(request, context);

    expect(response.status).toBe(401);
  });
});
