import { describe, it, expect } from "vitest";
import { DELETE } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function deleteClubRequest(clubId: string, opts: { token?: string }) {
  return {
    request: jsonRequest(`http://localhost/api/clubs/${clubId}`, {
      method: "DELETE",
      body: undefined,
      token: opts.token,
    }),
    context: { params: Promise.resolve({ clubId }) },
  };
}

describe("DELETE /api/clubs/:clubId", () => {
  it("hard-deletes a club with no tournament history when requested by an admin", async () => {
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

    const { request, context } = deleteClubRequest(club.id, { token });
    const response = await DELETE(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.hard).toBe(true);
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

    const { request, context } = deleteClubRequest(club.id, { token });
    const response = await DELETE(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 when there is no session", async () => {
    const club = await prisma.club.create({
      data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
    });

    const { request, context } = deleteClubRequest(club.id, {});
    const response = await DELETE(request, context);

    expect(response.status).toBe(401);
  });
});
