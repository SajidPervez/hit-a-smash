import { describe, it, expect } from "vitest";
import { prisma } from "@/lib/prisma";
import { signUp } from "@/server/auth/authService";
import { createSession } from "@/server/auth/sessionService";
import { jsonRequest } from "@/test/requestHelpers";
import { POST } from "./route";

function rateRequest(
  membershipId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/memberships/${membershipId}/skill-ratings`,
      { method: "POST", ...opts },
    ),
    context: { params: Promise.resolve({ membershipId }) },
  };
}

async function createActivePair() {
  const club = await prisma.club.create({
    data: {
      name: "Rating Route Club",
      inviteCode: Math.random().toString(36).slice(2, 8).toUpperCase(),
    },
  });
  const rater = await signUp({
    email: `rater-${Math.random()}@example.com`,
    password: "password123",
    name: "Rater",
  });
  const target = await signUp({
    email: `target-${Math.random()}@example.com`,
    password: "password123",
    name: "Target",
  });
  const raterMembership = await prisma.membership.create({
    data: {
      userId: rater.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: 3,
      selfSkillLevel: 3,
    },
  });
  const targetMembership = await prisma.membership.create({
    data: {
      userId: target.id,
      clubId: club.id,
      role: "MEMBER",
      status: "ACTIVE",
      skillLevel: 5,
      selfSkillLevel: 5,
    },
  });
  const token = (await createSession(rater.id)).token;
  return { club, rater, target, raterMembership, targetMembership, token };
}

describe("POST /api/memberships/:membershipId/skill-ratings", () => {
  it("stores the rating and recomputes the target's effective level", async () => {
    const { targetMembership, token } = await createActivePair();

    const { request, context } = rateRequest(targetMembership.id, {
      body: { skillLevel: 3 },
      token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    const body = await response.json();
    // (self 5 + peer 3) / 2 = 4
    expect(body.membership.skillLevel).toBe(4);
    expect(body.membership.skillAverage).toBe(4);
    expect(body.membership.skillRatingCount).toBe(2);
  });

  it("rejects rating yourself", async () => {
    const { raterMembership, token } = await createActivePair();

    const { request, context } = rateRequest(raterMembership.id, {
      body: { skillLevel: 3 },
      token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(403);
  });

  it("rejects an invalid rating value", async () => {
    const { targetMembership, token } = await createActivePair();

    const { request, context } = rateRequest(targetMembership.id, {
      body: { skillLevel: 9 },
      token,
    });
    const response = await POST(request, context);

    expect(response.status).toBe(400);
  });

  it("rejects an unauthenticated request", async () => {
    const { targetMembership } = await createActivePair();

    const { request, context } = rateRequest(targetMembership.id, {
      body: { skillLevel: 3 },
    });
    const response = await POST(request, context);

    expect(response.status).toBe(401);
  });
});
