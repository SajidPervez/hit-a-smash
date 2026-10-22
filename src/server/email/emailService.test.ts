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

describe("sendEmails (batching)", () => {
  const message = (i: number) => ({
    to: `p${i}@example.com`,
    subject: "Hello",
    text: `Hi ${i}`,
  });

  it("sends everyone in one batch request", async () => {
    stubFetchOk();

    await sendEmails([message(1), message(2), message(3)]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails/batch");
    const body = JSON.parse(String(init.body)) as { to: string[] }[];
    expect(body.map((e) => e.to[0])).toEqual([
      "p1@example.com",
      "p2@example.com",
      "p3@example.com",
    ]);
  });

  it("splits into batches of at most 100", async () => {
    stubFetchOk();

    await sendEmails(Array.from({ length: 250 }, (_, i) => message(i)));

    expect(fetchMock).toHaveBeenCalledTimes(3);
    const sizes = fetchMock.mock.calls.map(
      ([, init]) => (JSON.parse(String((init as RequestInit).body)) as unknown[]).length,
    );
    expect(sizes).toEqual([100, 100, 50]);
  });

  it("uses the single-email endpoint for one message", async () => {
    stubFetchOk();

    await sendEmails([message(1)]);

    expect(fetchMock.mock.calls[0][0]).toBe("https://api.resend.com/emails");
  });

  it("does nothing for an empty list or when delivery isn't configured", async () => {
    await sendEmails([]);
    vi.stubEnv("RESEND_API_KEY", "");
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

    const done = sendEmails([
      { to: "a@example.com", subject: "S", text: "t" },
      { to: "b@example.com", subject: "S", text: "t" },
    ]);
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
