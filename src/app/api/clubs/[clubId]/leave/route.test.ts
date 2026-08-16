import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function leaveRequest(clubId: string, opts: { token?: string }) {
  return {
    request: jsonRequest(`http://localhost/api/clubs/${clubId}/leave`, {
      body: {},
      token: opts.token,
    }),
    context: { params: Promise.resolve({ clubId }) },
  };
}

describe("POST /api/clubs/:clubId/leave", () => {
  it("lets a non-admin member leave the club", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
    });
    const { user, token } = await signUpAndLogin();
    await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: "MEMBER",
        status: "ACTIVE",
        skillLevel: 3,
      },
    });

    const { request, context } = leaveRequest(club.id, { token });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership.status).toBe("REMOVED");
  });

  it("returns 409 when an admin tries to leave", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
    });
    const { user, token } = await signUpAndLogin();
    await prisma.membership.create({
      data: {
        userId: user.id,
        clubId: club.id,
        role: "ADMIN",
        status: "ACTIVE",
        skillLevel: 3,
      },
    });

    const { request, context } = leaveRequest(club.id, { token });
    const response = await POST(request, context);

    expect(response.status).toBe(409);
  });

  it("returns 401 when there is no session", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
    });

    const { request, context } = leaveRequest(club.id, {});
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
