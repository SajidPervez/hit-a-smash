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
  it("creates a tournament once the club has 4+ active members", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "SINGLES" },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.tournament.format).toBe("SINGLES");
    expect(body.tournament.entrants).toHaveLength(4);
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

  it("returns 400 (not 500) when TEAM teamSize doesn't divide the member count evenly", async () => {
    const { club, ownerToken } = await buildClubWithActiveMembers(4);

    const { request, context } = tournamentsRequest(club.id, {
      body: { format: "TEAM", teamSize: 3 },
      token: ownerToken,
    });
    const response = await createTournamentRoute(request, context);

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toMatch(/divisible/i);
  });
});
