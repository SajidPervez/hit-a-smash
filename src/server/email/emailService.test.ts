import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendFeedbackNotification,
  sendSignupNotification,
} from "./emailService";

const fetchMock = vi.fn();

type CallBody = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  reply_to?: string;
  attachments?: { filename: string; content: string }[];
};

function lastCallBody(): CallBody {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  expect(url).toBe("https://api.resend.com/emails");
  const headers = init.headers as Record<string, string>;
  expect(headers.authorization).toBe("Bearer re_test_key");
  return JSON.parse(String(init.body)) as CallBody;
}

function stubFetchOk() {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ id: "email-1" }), { status: 200 }),
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ id: "email-1" }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  vi.stubEnv("MAIL_FROM", "Hit a smash <test@example.com>");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("emailService", () => {
  it("sends the signup notification to the default recipient", async () => {
    stubFetchOk();

    await sendSignupNotification({ name: "Ada", email: "ada@example.com" });

    const body = lastCallBody();
    expect(body.from).toBe("Hit a smash <test@example.com>");
    expect(body.to).toEqual(["owner@example.com"]);
    expect(body.subject).toBe("New Hit a smash signup: Ada");
    expect(body.text).toContain("ada@example.com");
    expect(body.reply_to).toBeUndefined();
    expect(body.attachments).toBeUndefined();
  });

  it("sends feedback with reply-to and a base64 screenshot attachment", async () => {
    stubFetchOk();

    await sendFeedbackNotification({
      type: "BUG",
      message: "Bracket broke\non <script>alert(1)</script>",
      userEmail: "reporter@example.com",
      userName: "Reporter",
      pageUrl: "http://localhost/clubs/abc",
      userAgent: "TestAgent/1.0",
      screenshotDataUrl: "data:image/jpeg;base64,QUJD",
    });

    const body = lastCallBody();
    expect(body.subject).toContain("Bug report");
    expect(body.subject).toContain("reporter@example.com");
    expect(body.reply_to).toBe("reporter@example.com");
    expect(body.text).toContain("Bracket broke");
    // Message is HTML-escaped in the html part.
    expect(body.text).toContain("<script>alert(1)</script>");
    expect(body.attachments).toEqual([
      { filename: "page-screenshot.jpg", content: "QUJD" },
    ]);
  });

  it("skips entirely when Resend is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    stubFetchOk();

    await sendSignupNotification({ name: "Ada", email: "ada@example.com" });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("resolves without throwing when Resend rejects the email", async () => {
    fetchMock.mockResolvedValue(new Response("Forbidden", { status: 403 }));

    await expect(
      sendSignupNotification({ name: "Ada", email: "ada@example.com" }),
    ).resolves.toBeUndefined();
  });

  it("resolves without throwing when the network call fails", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));

    await expect(
      sendFeedbackNotification({
        type: "FEATURE",
        message: "Night mode",
        userEmail: null,
        userName: null,
        pageUrl: null,
        userAgent: null,
        screenshotDataUrl: null,
      }),
    ).resolves.toBeUndefined();
  });

  it("honours a NOTIFY_EMAIL override", async () => {
    vi.resetModules();
    vi.stubEnv("NOTIFY_EMAIL", "override@example.com");
    stubFetchOk();
    const mod = await import("./emailService");

    await mod.sendSignupNotification({ name: "Ada", email: "ada@example.com" });

    expect(lastCallBody().to).toEqual(["override@example.com"]);
  });
});
