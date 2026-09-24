import { describe, it, expect } from "vitest";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";
import { prisma } from "@/lib/prisma";

describe("POST /api/user/tour-complete", () => {
  it("marks the tour as completed for the signed-in user", async () => {
    const { user, token } = await signUpAndLogin();

    const response = await POST(
      jsonRequest("http://localhost/api/user/tour-complete", {
        method: "POST",
        body: {},
        token,
      }),
    );

    expect(response.status).toBe(200);
    const persisted = await prisma.user.findUnique({ where: { id: user.id } });
    expect(persisted?.tourCompletedAt).not.toBeNull();
  });

  it("returns 401 without a session", async () => {
    const response = await POST(
      jsonRequest("http://localhost/api/user/tour-complete", {
        method: "POST",
        body: {},
      }),
    );

    expect(response.status).toBe(401);
  });
});
