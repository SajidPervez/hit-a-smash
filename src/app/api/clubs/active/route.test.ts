import { describe, it, expect } from "vitest";
import { POST as createClubRoute } from "../route";
import { POST as setActive } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";

describe("POST /api/clubs/active", () => {
  it("sets the caller's active club when they are a member", async () => {
    const { token } = await signUpAndLogin();
    const createResponse = await createClubRoute(
      jsonRequest("http://localhost/api/clubs", {
        body: { name: "Smashville" },
        token,
      }),
    );
    const { club } = await createResponse.json();

    const response = await setActive(
      jsonRequest("http://localhost/api/clubs/active", {
        body: { clubId: club.id },
        token,
      }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.user.activeClubId).toBe(club.id);
  });

  it("returns 403 when the caller is not a member of the club", async () => {
    const { token: ownerToken } = await signUpAndLogin();
    const createResponse = await createClubRoute(
      jsonRequest("http://localhost/api/clubs", {
        body: { name: "Smashville" },
        token: ownerToken,
      }),
    );
    const { club } = await createResponse.json();

    const { token: outsiderToken } = await signUpAndLogin();
    const response = await setActive(
      jsonRequest("http://localhost/api/clubs/active", {
        body: { clubId: club.id },
        token: outsiderToken,
      }),
    );

    expect(response.status).toBe(403);
  });
});
