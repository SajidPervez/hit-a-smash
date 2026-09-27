/**
 * Notification emails sent through the Resend HTTP API (no SDK needed —
 * plain fetch keeps the dependency tree small).
 *
 * Configuration (Vercel env vars, mirrored into .env.local via
 * `vercel env pull` for local runs):
 * - RESEND_API_KEY — Resend API key (re_...)
 * - MAIL_FROM      — e.g. "Hit a smash <noreply@yourdomain.com>"
 * - NOTIFY_EMAIL   — optional override; defaults to owner@example.com
 *
 * Every sender is best-effort: when the env is missing, or the API call
 * fails, we log and give up instead of disturbing the user-facing flow
 * (signup must never break because an email couldn't be sent).
 */

import { after } from "next/server";

const RESEND_API_URL = "https://api.resend.com/emails";

/** Hard cap so a hung Resend call can never stall the request that triggered it. */
const SEND_TIMEOUT_MS = 5000;

/**
 * Runs a notification sender after the response is sent, when running
 * inside a Next request scope (`after` keeps the Vercel invocation alive
 * via waitUntil — the user never waits for the email). Outside a request
 * scope (unit tests, scripts) `after` throws, so fall back to running the
 * work immediately; the senders themselves are fire-safe.
 */
export function notifyInBackground(work: () => Promise<void>): void {
  try {
    after(work);
  } catch {
    void work().catch((err) => {
      console.error("[email] background notification failed:", err);
    });
  }
}

export const NOTIFY_EMAIL_TO = process.env.NOTIFY_EMAIL ?? "owner@example.com";

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}

type SendEmailInput = {
  subject: string;
  text: string;
  html?: string;
  /** Set so the owner can hit "reply" and answer the user directly. */
  replyTo?: string;
  /** Base64-encoded attachment bodies (no data: URL prefix). */
  attachments?: { filename: string; content: string }[];
};

type ResendSendResponse = { id?: string; message?: string };

/**
 * Fire-safe send: returns true when the email was accepted by Resend,
 * false otherwise — but never throws.
 */
async function sendEmail(input: SendEmailInput): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  if (!apiKey || !from) {
    // Quiet skip in local dev / unconfigured deploys.
    return false;
  }

  const payload = {
    from,
    to: [NOTIFY_EMAIL_TO],
    subject: input.subject,
    text: input.text,
    ...(input.html ? { html: input.html } : {}),
    ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
  };

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.error(
        `[email] Resend rejected the email (status ${response.status}):`,
        await response.text().catch(() => ""),
      );
      return false;
    }
    const body = (await response.json()) as ResendSendResponse;
    console.log(`[email] sent "${input.subject}" to ${NOTIFY_EMAIL_TO} (id: ${body.id ?? "unknown"})`);
    return true;
  } catch (err) {
    console.error("[email] failed to send notification email:", err);
    return false;
  }
}

/** Notifies the site owner that a new account was created. */
export async function sendSignupNotification(user: {
  name: string;
  email: string;
}): Promise<void> {
  if (!isEmailDeliveryConfigured()) return;

  const now = new Date().toISOString();
  await sendEmail({
    subject: `New Hit a smash signup: ${user.name}`,
    text: [
      "A new player just signed up for Hit a smash.",
      "",
      `Name:  ${user.name}`,
      `Email: ${user.email}`,
      `Time:  ${now}`,
    ].join("\n"),
    html: [
      "<p>A new player just signed up for Hit a smash.</p>",
      "<ul>",
      `<li><strong>Name:</strong> ${escapeHtml(user.name)}</li>`,
      `<li><strong>Email:</strong> ${escapeHtml(user.email)}</li>`,
      `<li><strong>Time:</strong> ${now}</li>`,
      "</ul>",
    ].join(""),
  });
}

export type FeedbackNotification = {
  type: "BUG" | "FEATURE" | "OTHER";
  message: string;
  /** Signed-in email, or the contact email the visitor typed in. */
  userEmail: string | null;
  /** Signed-in display name, when known. */
  userName?: string | null;
  pageUrl: string | null;
  userAgent: string | null;
  /** Full data URL (data:image/...;base64,…) of the captured page, if any. */
  screenshotDataUrl?: string | null;
};

const FEEDBACK_TYPE_LABELS: Record<FeedbackNotification["type"], string> = {
  BUG: "Bug report",
  FEATURE: "Feature request",
  OTHER: "Other",
};

/** Notifies the site owner about an in-app feedback submission. */
export async function sendFeedbackNotification(
  feedback: FeedbackNotification,
): Promise<void> {
  if (!isEmailDeliveryConfigured()) return;

  const label = FEEDBACK_TYPE_LABELS[feedback.type];
  const who = feedback.userEmail ?? "anonymous visitor";
  const name = feedback.userName ? ` (${feedback.userName})` : "";

  const textLines = [
    `New ${label.toLowerCase()} submitted from Hit a smash.`,
    "",
    `From:    ${who}${name}`,
    `Page:    ${feedback.pageUrl ?? "(unknown)"}`,
    `Type:    ${label}`,
    `Time:    ${new Date().toISOString()}`,
    `Browser: ${feedback.userAgent ?? "(unknown)"}`,
    feedback.screenshotDataUrl ? "A screenshot of the page is attached." : "",
    "",
    "Message:",
    feedback.message,
  ].filter((line) => line !== "");

  const attachments = feedback.screenshotDataUrl
    ? [
        {
          filename: "page-screenshot.jpg",
          content: dataUrlToBase64(feedback.screenshotDataUrl),
        },
      ]
    : undefined;

  await sendEmail({
    subject: `[Hit a smash] ${label} from ${who}`,
    text: textLines.join("\n"),
    html: [
      `<p>New <strong>${escapeHtml(label)}</strong> submitted from Hit a smash.</p>`,
      "<ul>",
      `<li><strong>From:</strong> ${escapeHtml(who)}${escapeHtml(name)}</li>`,
      `<li><strong>Page:</strong> ${escapeHtml(feedback.pageUrl ?? "(unknown)")}</li>`,
      `<li><strong>Type:</strong> ${escapeHtml(label)}</li>`,
      `<li><strong>Browser:</strong> ${escapeHtml(feedback.userAgent ?? "(unknown)")}</li>`,
      "</ul>",
      "<p><strong>Message:</strong></p>",
      `<p>${escapeHtml(feedback.message).replace(/\n/g, "<br />")}</p>`,
      feedback.screenshotDataUrl
        ? "<p>A screenshot of the page is attached.</p>"
        : "",
    ].filter(Boolean).join(""),
    replyTo: feedback.userEmail ?? undefined,
    attachments,
  });
}

/** Strips the `data:...;base64,` prefix, leaving the raw base64 body. */
function dataUrlToBase64(dataUrl: string): string {
  const commaIndex = dataUrl.indexOf(",");
  return commaIndex === -1 ? dataUrl : dataUrl.slice(commaIndex + 1);
}

// Entity strings are assembled via concatenation so the source never
// contains raw HTML entities (editors/writers tend to decode them).
const HTML_ESCAPES: Record<string, string> = {
  "&": "&" + "amp;",
  "<": "&" + "lt;",
  ">": "&" + "gt;",
  '"': "&" + "quot;",
  "'": "&" + "#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>\"']/g, (char) => HTML_ESCAPES[char]);
}
