import { describe, it, expect } from "vitest";
import { PATCH } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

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

async function buildActiveMembership() {
  const club = await prisma.club.create({
    data: { name: "Test Club", inviteCode: `CODE${Math.random()}` },
  });
  const { user, token } = await signUpAndLogin();
  const membership = await prisma.membership.create({
    data: {
      userId: user.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: 3,
    },
  });
  return { club, user, token, membership };
}

describe("PATCH /api/memberships/:membershipId/skill-level", () => {
  it("updates the skill level when requested by the member themselves", async () => {
    const { token, membership } = await buildActiveMembership();

    const { request, context } = skillLevelRequest(membership.id, {
      body: { skillLevel: 4 },
      token,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership.skillLevel).toBe(4);
  });

  it("returns 403 when requested by someone with no access", async () => {
    const { membership } = await buildActiveMembership();
    const { token: outsiderToken } = await signUpAndLogin();

    const { request, context } = skillLevelRequest(membership.id, {
      body: { skillLevel: 4 },
      token: outsiderToken,
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 when there is no session", async () => {
    const { membership } = await buildActiveMembership();

    const { request, context } = skillLevelRequest(membership.id, {
      body: { skillLevel: 4 },
    });
    const response = await PATCH(request, context);

    expect(response.status).toBe(401);
  });
});
