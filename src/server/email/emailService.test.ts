import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  sendEmails,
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
  vi.stubEnv("NOTIFY_EMAIL", "owner@example.com");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("emailService", () => {
  it("sends the signup notification to NOTIFY_EMAIL", async () => {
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

  it("skips owner notifications when NOTIFY_EMAIL is not set", async () => {
    vi.stubEnv("NOTIFY_EMAIL", "");
    stubFetchOk();

    await sendSignupNotification({ name: "Ada", email: "ada@example.com" });
    await sendFeedbackNotification({
      type: "OTHER",
      message: "Hi",
      userEmail: null,
      pageUrl: null,
      userAgent: null,
    });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still emails a named recipient when NOTIFY_EMAIL is not set", async () => {
    vi.stubEnv("NOTIFY_EMAIL", "");
    stubFetchOk();

    await sendEmails([{ to: "player@example.com", subject: "Hi", text: "Hi" }]);

    expect(lastCallBody().to).toEqual(["player@example.com"]);
  });
});

describe("sendEmails (paced bulk sending)", () => {
  const message = (i: number) => ({
    to: `p${i}@example.com`,
    subject: "Hello",
    text: `Hi ${i}`,
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends each recipient their own email to the normal endpoint", async () => {
    stubFetchOk();

    await sendEmails([message(1), message(2), message(3)]);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sent = fetchMock.mock.calls.map(([url, init]) => ({
      url,
      to: (JSON.parse(String((init as RequestInit).body)) as { to: string[] }).to,
    }));
    expect(sent).toEqual([
      { url: "https://api.resend.com/emails", to: ["p1@example.com"] },
      { url: "https://api.resend.com/emails", to: ["p2@example.com"] },
      { url: "https://api.resend.com/emails", to: ["p3@example.com"] },
    ]);
  });

  it("spaces sends out by the configured interval", async () => {
    vi.resetModules();
    vi.stubEnv("EMAIL_SEND_INTERVAL_MS", "500");
    stubFetchOk();
    const { sendEmails: paced } = await import("./emailService");
    vi.useFakeTimers();

    const done = paced([message(1), message(2), message(3)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(500);
    await done;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("keeps the spacing across notices that overlap", async () => {
    vi.resetModules();
    vi.stubEnv("EMAIL_SEND_INTERVAL_MS", "500");
    stubFetchOk();
    const { sendEmails: paced } = await import("./emailService");
    vi.useFakeTimers();

    const first = paced([message(1), message(2)]);
    const second = paced([message(3), message(4)]);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("does nothing for an empty list or when delivery isn't configured", async () => {
    await sendEmails([]);
    vi.stubEnv("RESEND_API_KEY", "");
    vi.spyOn(console, "log").mockImplementation(() => {});
    await sendEmails([message(1), message(2)]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("rate limiting", () => {
  const rateLimited = (retryAfter?: string) =>
    new Response(JSON.stringify({ message: "Too many requests" }), {
      status: 429,
      headers: retryAfter ? { "retry-after": retryAfter } : {},
    });
  const ok = () =>
    new Response(JSON.stringify({ id: "email-1" }), { status: 200 });

  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries a 429 after the Retry-After delay and then succeeds", async () => {
    fetchMock.mockResolvedValueOnce(rateLimited("2")).mockResolvedValueOnce(ok());

    const done = sendSignupNotification({ name: "Ada", email: "ada@example.com" });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Not retried before the server-requested delay has passed.
    await vi.advanceTimersByTimeAsync(1500);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    await done;
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("backs off exponentially when there is no Retry-After header", async () => {
    fetchMock
      .mockResolvedValueOnce(rateLimited())
      .mockResolvedValueOnce(rateLimited())
      .mockResolvedValueOnce(ok());

    const done = sendSignupNotification({ name: "Ada", email: "ada@example.com" });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(800); // ~500ms + jitter
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1400); // ~1000ms + jitter
    await done;
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up after a few attempts without throwing", async () => {
    fetchMock.mockImplementation(async () => rateLimited("1"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const done = sendSignupNotification({ name: "Ada", email: "ada@example.com" });
    await vi.advanceTimersByTimeAsync(10000);
    await expect(done).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("does not retry other errors", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: "invalid" }), { status: 422 }),
    );
    vi.spyOn(console, "error").mockImplementation(() => {});

    await sendSignupNotification({ name: "Ada", email: "ada@example.com" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
