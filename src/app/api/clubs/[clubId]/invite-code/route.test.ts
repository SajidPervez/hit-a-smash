import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function regenerateRequest(clubId: string, opts: { token?: string }) {
  return {
    request: jsonRequest(`http://localhost/api/clubs/${clubId}/invite-code`, {
      body: {},
      token: opts.token,
    }),
    context: { params: Promise.resolve({ clubId }) },
  };
}

describe("POST /api/clubs/:clubId/invite-code", () => {
  it("regenerates the invite code when requested by an admin", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: "OLDCODE" },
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

    const { request, context } = regenerateRequest(club.id, { token });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.club.inviteCode).not.toBe("OLDCODE");
  });

  it("returns 403 when the requester is not an admin", async () => {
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

    const { request, context } = regenerateRequest(club.id, { token });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 when there is no session", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
    });

    const { request, context } = regenerateRequest(club.id, {});
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
