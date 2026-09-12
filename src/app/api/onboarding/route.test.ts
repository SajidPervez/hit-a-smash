import { describe, it, expect } from "vitest";
import { POST as createClubRoute } from "../clubs/route";
import { POST as joinClubRoute } from "../clubs/join/route";
import { POST as onboard } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

async function createPendingMembership() {
  const { token: ownerToken } = await signUpAndLogin();
  const createResponse = await createClubRoute(
    jsonRequest("http://localhost/api/clubs", {
      body: { name: "Smashville" },
      token: ownerToken,
    }),
  );
  const { club } = await createResponse.json();

  const { token: joinerToken } = await signUpAndLogin();
  const joinResponse = await joinClubRoute(
    jsonRequest("http://localhost/api/clubs/join", {
      body: { inviteCode: club.inviteCode },
      token: joinerToken,
    }),
  );
  const { membership } = await joinResponse.json();

  return { membership, joinerToken };
}

describe("POST /api/onboarding", () => {
  it("activates the membership when a valid skill level is submitted", async () => {
    const { membership, joinerToken } = await createPendingMembership();

    const response = await onboard(
      jsonRequest("http://localhost/api/onboarding", {
        body: { membershipId: membership.id, skillLevel: 4 },
        token: joinerToken,
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.membership).toMatchObject({ status: "ACTIVE", skillLevel: 4 });
  });

  it("returns 403 when submitting for someone else's membership", async () => {
    const { membership } = await createPendingMembership();
    const { token: outsiderToken } = await signUpAndLogin();

    const response = await onboard(
      jsonRequest("http://localhost/api/onboarding", {
        body: { membershipId: membership.id, skillLevel: 4 },
        token: outsiderToken,
      }),
    );

    expect(response.status).toBe(403);
  });
  it("returns 403 for a removed membership without reactivating it", async () => {
    const { membership, joinerToken } = await createPendingMembership();
    await prisma.membership.update({
      where: { id: membership.id },
      data: { status: "REMOVED", skillLevel: null },
    });

    const response = await onboard(
      jsonRequest("http://localhost/api/onboarding", {
        body: { membershipId: membership.id, skillLevel: 4 },
        token: joinerToken,
      }),
    );

    expect(response.status).toBe(403);
    expect(
      await prisma.membership.findUnique({ where: { id: membership.id } }),
    ).toMatchObject({ status: "REMOVED", skillLevel: null });
  });

  it("returns 401 when there is no session", async () => {
    const response = await onboard(
      jsonRequest("http://localhost/api/onboarding", {
        body: { membershipId: "whatever", skillLevel: 4 },
      }),
    );

    expect(response.status).toBe(401);
  });
});
