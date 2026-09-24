import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

function dismissRequest(membershipId: string, opts: { token?: string } = {}) {
  return {
    request: jsonRequest(
      `http://localhost/api/memberships/${membershipId}/checklist-dismiss`,
      { method: "POST", body: {}, ...opts },
    ),
    context: { params: Promise.resolve({ membershipId }) },
  };
}

async function buildAdminMembership() {
  const { user, token } = await signUpAndLogin();
  const club = await prisma.club.create({
    data: {
      name: "Checklist Club",
      inviteCode: `CLIST${Math.floor(Math.random() * 90 + 10)}`,
      memberships: {
        create: {
          userId: user.id,
          role: "ADMIN",
          status: "ACTIVE",
          skillLevel: 3,
        },
      },
    },
    include: { memberships: true },
  });
  return { user, token, club, membership: club.memberships[0] };
}

describe("POST /api/memberships/:membershipId/checklist-dismiss", () => {
  it("dismisses the checklist for the member's own membership", async () => {
    const { user, token, membership } = await buildAdminMembership();

    const { request, context } = dismissRequest(membership.id, { token });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const persisted = await prisma.membership.findUnique({
      where: { id: membership.id },
    });
    expect(persisted?.setupChecklistDismissedAt).not.toBeNull();
    expect(persisted?.userId).toBe(user.id);
  });

  it("returns 403 for someone else's membership", async () => {
    const { membership } = await buildAdminMembership();
    const { token: outsiderToken } = await signUpAndLogin();

    const { request, context } = dismissRequest(membership.id, {
      token: outsiderToken,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("returns 401 without a session", async () => {
    const { membership } = await buildAdminMembership();

    const { request, context } = dismissRequest(membership.id);
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
