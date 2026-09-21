import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { POST } from "./route";
import { jsonRequest, signUpAndLogin } from "@/test/requestHelpers";

function feedbackRequest(body: unknown, opts: { token?: string } = {}) {
  return jsonRequest("http://localhost/api/feedback", {
    body,
    token: opts.token,
    method: "POST",
  });
}

describe("POST /api/feedback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("persists an anonymous submission and returns 201", async () => {
    const response = await POST(
      feedbackRequest({
        type: "FEATURE",
        message: "Please add dark confetti",
        email: "visitor@example.com",
        pageUrl: "http://localhost/clubs",
      }),
    );

    expect(response.status).toBe(201);
    const stored = await prisma.feedback.findFirst({
      where: { userEmail: "visitor@example.com" },
    });
    expect(stored).toMatchObject({
      type: "FEATURE",
      message: "Please add dark confetti",
      pageUrl: "http://localhost/clubs",
      userId: null,
      screenshot: null,
    });
  });

  it("attaches the signed-in user and ignores the provided email", async () => {
    const { user, token } = await signUpAndLogin({
      email: "feedback-user@example.com",
    });

    const response = await POST(
      feedbackRequest(
        {
          type: "BUG",
          message: "Leaderboard shows stale data",
          email: "someone-else@example.com",
        },
        { token },
      ),
    );

    expect(response.status).toBe(201);
    const stored = await prisma.feedback.findFirst({
      where: { userId: user.id },
    });
    expect(stored).toMatchObject({
      type: "BUG",
      userEmail: "feedback-user@example.com",
    });
  });

  it("stores the screenshot data URL and user agent", async () => {
    const { token } = await signUpAndLogin({
      email: "screenshot-user@example.com",
    });

    const request = new Request("http://localhost/api/feedback", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `session=${token}`,
        "user-agent": "TestAgent/1.0",
      },
      body: JSON.stringify({
        type: "OTHER",
        message: "Screenshot attached",
        screenshot: "data:image/jpeg;base64,QUJD",
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(201);
    const stored = await prisma.feedback.findFirst({
      where: { message: "Screenshot attached" },
    });
    expect(stored).toMatchObject({
      screenshot: "data:image/jpeg;base64,QUJD",
      userAgent: "TestAgent/1.0",
      userEmail: "screenshot-user@example.com",
    });
  });

  it("returns 400 for an invalid payload without persisting", async () => {
    const response = await POST(
      feedbackRequest({ type: "NOPE", message: "" }),
    );

    expect(response.status).toBe(400);
    expect(await prisma.feedback.count()).toBe(0);
  });

  it("returns 400 when the screenshot is too large", async () => {
    const response = await POST(
      feedbackRequest({
        type: "BUG",
        message: "huge",
        screenshot: `data:image/jpeg;base64,${"A".repeat(5_000_000)}`,
      }),
    );

    expect(response.status).toBe(400);
    expect(await prisma.feedback.count()).toBe(0);
  });

  it("returns 429 after the email window is exhausted", async () => {
    const { token } = await signUpAndLogin({
      email: "limited-feedback@example.com",
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await POST(
        feedbackRequest(
          { type: "BUG", message: `report ${attempt}` },
          { token },
        ),
      );
      expect(response.status).toBe(201);
    }

    const response = await POST(
      feedbackRequest({ type: "BUG", message: "one too many" }, { token }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toMatch(/^\d+$/);
    expect(await prisma.feedback.count()).toBe(5);
  });
});
