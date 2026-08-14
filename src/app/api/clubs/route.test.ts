import { describe, it, expect } from "vitest";
import { POST, GET } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";

describe("POST /api/clubs", () => {
  it("creates a club for the authenticated user, who becomes admin", async () => {
    const { token } = await signUpAndLogin();

    const response = await POST(
      jsonRequest("http://localhost/api/clubs", {
        body: { name: "Smashville" },
        token,
      }),
    );

    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.club).toMatchObject({ name: "Smashville" });
    expect(body.club.inviteCode).toBeTruthy();
    expect(body.membership.role).toBe("ADMIN");
  });

  it("returns 401 when there is no session", async () => {
    const response = await POST(
      jsonRequest("http://localhost/api/clubs", { body: { name: "Nope" } }),
    );

    expect(response.status).toBe(401);
  });
});

describe("GET /api/clubs", () => {
  it("lists the authenticated user's clubs with their active club id", async () => {
    const { token } = await signUpAndLogin();
    const createResponse = await POST(
      jsonRequest("http://localhost/api/clubs", {
        body: { name: "Smashville" },
        token,
      }),
    );
    const { club } = await createResponse.json();

    const response = await GET(
      jsonRequest("http://localhost/api/clubs", { method: "GET", token }),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.clubs).toHaveLength(1);
    expect(body.clubs[0]).toMatchObject({ id: club.id, role: "ADMIN" });
    expect(body.activeClubId).toBeNull();
  });

  it("returns 401 when there is no session", async () => {
    const response = await GET(
      jsonRequest("http://localhost/api/clubs", { method: "GET" }),
    );

    expect(response.status).toBe(401);
  });
});
