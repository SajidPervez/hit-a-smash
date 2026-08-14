import { describe, it, expect } from "vitest";
import { POST as createClubRoute } from "../route";
import { POST as joinRoute } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";

describe("POST /api/clubs/join", () => {
  it("joins a club with a valid invite code as a pending member", async () => {
    const { token: ownerToken } = await signUpAndLogin();
    const createResponse = await createClubRoute(
      jsonRequest("http://localhost/api/clubs", {
        body: { name: "Smashville" },
        token: ownerToken,
      }),
    );
    const { club } = await createResponse.json();

    const { token: joinerToken } = await signUpAndLogin();
    const response = await joinRoute(
      jsonRequest("http://localhost/api/clubs/join", {
        body: { inviteCode: club.inviteCode },
        token: joinerToken,
      }),
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.membership).toMatchObject({
      clubId: club.id,
      role: "MEMBER",
      status: "PENDING",
    });
  });

  it("returns 404 for an invalid invite code", async () => {
    const { token } = await signUpAndLogin();

    const response = await joinRoute(
      jsonRequest("http://localhost/api/clubs/join", {
        body: { inviteCode: "NOTREAL" },
        token,
      }),
    );

    expect(response.status).toBe(404);
  });
});
