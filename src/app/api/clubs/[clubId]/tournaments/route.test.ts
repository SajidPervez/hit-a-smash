import { describe, it, expect } from "vitest";
import { POST as createClubRoute } from "../../route";
import { POST as joinClubRoute } from "../../join/route";
import { POST as onboard } from "../../../onboarding/route";
import { POST as createTournamentRoute } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";

async function buildClubWithActiveMembers(count: number) {
  const { token: ownerToken } = await signUpAndLogin();
  const createResponse = await createClubRoute(
    jsonRequest("http://localhost/api/clubs", {
      body: { name: "Smashville" },
      token: ownerToken,
    }),
  );
  const { club, membership: ownerMembership } = await createResponse.json();
  await onboard(
    jsonRequest("http://localhost/api/onboarding", {
      body: { membershipId: ownerMembership.id, skillLevel: 3 },
      token: ownerToken,
    }),
  );

  for (let i = 1; i < count; i++) {
    const { token } = await signUpAndLogin();
    const joinResponse = await joinClubRoute(
      jsonRequest("http://localhost/api/clubs/join", {
        body: { inviteCode: club.inviteCode },
        token,
      }),
    );
    const { membership } = await joinResponse.json();
    await onboard(
      jsonRequest("http://localhost/api/onboarding", {
        body: { membershipId: membership.id, skillLevel: 3 },
        token,
      }),
    );
  }

  return { club, ownerToken };
}

function tournamentsRequest(
  clubId: string,
  opts: { body: unknown; token?: string },
) {
  return {
    request: jsonRequest(
      `http://localhost/api/clubs/${clubId}/tournaments`,
      opts,
    ),
    context: { params: Promise.resolve({ clubId }) },
  };
}

describe("POST /api/clubs/:clubId/tournaments", () => {
  it("creates an ENROLLING tournament shell with its editable title", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES", title: "Saturday Smash Open" },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.tournament.format).toBe("SINGLES");
    expect(body.tournament.status).toBe("ENROLLING");
    expect(body.tournament.title).toBe("Saturday Smash Open");
  });

  it("generates a month-year title when none is supplied", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES" },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.tournament.title).toMatch(
      /^[A-Z][a-z]+ \d{4} Tournament$/,
    );
  });

  it("returns 400 when the club has fewer than 4 active members", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(2);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES" },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(400);
  });

  it("returns 401 when there is no session", async () => {
    const { club } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES" },
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(401);
  });

  it("returns 403 when the requester is an active member but not an admin", async () => {
    const { club } = await buildClubWithActiveMembers(4);
    const { token: memberToken } = await signUpAndLogin();
    const joinResponse = await joinClubRoute(
      jsonRequest("http://localhost/api/clubs/join", {
        body: { inviteCode: club.inviteCode },
        token: memberToken,
      }),
    );
    const { membership } = await joinResponse.json();
    await onboard(
      jsonRequest("http://localhost/api/onboarding", {
        body: { membershipId: membership.id, skillLevel: 3 },
        token: memberToken,
      }),
    );

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES" },
      token: memberToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(403);
  });

  it("creates a GROUP_KNOCKOUT shell with a valid knockoutCutoff", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES", structure: "GROUP_KNOCKOUT", knockoutCutoff: 4 },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.tournament.structure).toBe("GROUP_KNOCKOUT");
    expect(body.tournament.knockoutCutoff).toBe(4);
  });

  it("returns 400 for a non-power-of-2 knockoutCutoff", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES", structure: "GROUP_KNOCKOUT", knockoutCutoff: 6 },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(400);
  });
});

// TEAM teamSize divisibility is now checked at finalize time (against the
// enrolled roster), not at creation — see finalize/route.test.ts.
