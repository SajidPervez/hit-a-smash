/**
 * Notification emails sent through the Resend HTTP API (no SDK needed —
 * plain fetch keeps the dependency tree small).
 *
 * Configuration (Vercel env vars, mirrored into .env.local via
 * `vercel env pull` for local runs):
 * - RESEND_API_KEY — Resend API key (re_...)
 * - MAIL_FROM      — e.g. "Hit a smash <noreply@yourdomain.com>"
 * - NOTIFY_EMAIL   — where owner notifications (signups, feedback) go; when
 *                    unset, those notifications are skipped
 *
 * Most senders are best-effort owner notifications: when the env is missing,
 * or the API call fails, we log and give up instead of disturbing the
 * user-facing flow (signup must never break because an email couldn't be
 * sent). The exception is sendMagicLinkEmail — it reports success/failure so
 * the request route can tell the user to retry.
 */

import { after } from "next/server";

const RESEND_API_URL = "https://api.resend.com/emails";

/** Hard cap so a hung Resend call can never stall the request that triggered it. */
const SEND_TIMEOUT_MS = 5000;

/**
 * Resend rate-limits by requests per second. A 429 means the request was
 * rejected (nothing was sent), so it is safe to retry after backing off.
 */
const MAX_ATTEMPTS = 4;
const BASE_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 8000;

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

/**
 * The site owner's notification address, from the environment only — the
 * repo is public, so no personal address is ever baked into the code.
 */
function ownerNotificationAddress(): string | null {
  return process.env.NOTIFY_EMAIL?.trim() || null;
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
}

export type EmailMessage = {
  subject: string;
  text: string;
  html?: string;
  /** Recipient; defaults to the site-owner notification address (NOTIFY_EMAIL). */
  to?: string;
  /** Set so the owner can hit "reply" and answer the user directly. */
  replyTo?: string;
  /** Base64-encoded attachment bodies (no data: URL prefix). */
  attachments?: { filename: string; content: string }[];
};

type ResendSendResponse = { id?: string; message?: string };

function toResendPayload(from: string, to: string, input: EmailMessage) {
  return {
    from,
    to: [to],
    subject: input.subject,
    text: input.text,
    ...(input.html ? { html: input.html } : {}),
    ...(input.replyTo ? { reply_to: input.replyTo } : {}),
    ...(input.attachments?.length ? { attachments: input.attachments } : {}),
  };
}

function backoffDelayMs(response: Response, attempt: number): number {
  const retryAfterSeconds = Number(response.headers.get("retry-after"));
  const base =
    Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? retryAfterSeconds * 1000
      : BASE_BACKOFF_MS * 2 ** attempt;
  // A little jitter so concurrent senders don't retry in lockstep.
  return Math.min(base, MAX_BACKOFF_MS) + Math.floor(Math.random() * 250);
}

/**
 * POSTs to Resend, retrying rate-limited (429) responses with exponential
 * backoff (honouring Retry-After). Returns the final response, or null when
 * the request itself failed (network error or timeout) — never throws.
 */
async function postToResend(
  url: string,
  apiKey: string,
  payload: unknown,
): Promise<Response | null> {
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch (err) {
      console.error("[email] failed to send notification email:", err);
      return null;
    }
    if (response.status !== 429 || attempt >= MAX_ATTEMPTS - 1) {
      return response;
    }
    const delay = backoffDelayMs(response, attempt);
    console.warn(
      `[email] Resend rate limit hit; retrying in ${delay}ms (attempt ${attempt + 2}/${MAX_ATTEMPTS})`,
    );
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}

/**
 * Fire-safe send: returns true when the email was accepted by Resend,
 * false otherwise — but never throws.
 */
async function sendEmail(input: EmailMessage): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  const to = input.to ?? ownerNotificationAddress();
  if (!apiKey || !from || !to) {
    // Quiet skip in local dev / unconfigured deploys — logged so the
    // would-have-been-sent email stays visible while testing locally
    // (the same trick the magic-link flow uses with its printed dev link).
    console.log(
      `[email] delivery not configured — skipped "${input.subject}" to ${to ?? "the owner (NOTIFY_EMAIL unset)"}`,
    );
    return false;
  }

  const response = await postToResend(
    RESEND_API_URL,
    apiKey,
    toResendPayload(from, to, input),
  );
  if (!response) return false;
  if (!response.ok) {
    console.error(
      "[email] Resend rejected the email (status %d):",
      response.status,
      await response.text().catch(() => ""),
    );
    return false;
  }
  const body = (await response.json().catch(() => ({}))) as ResendSendResponse;
  console.log(`[email] sent "${input.subject}" to ${to} (id: ${body.id ?? "unknown"})`);
  return true;
}

/**
 * Minimum gap between bulk sends. Resend's limit is per team (10 requests a
 * second here, 2 on some plans), so a notice to a whole club is spread out
 * instead of fired back to back. EMAIL_SEND_INTERVAL_MS overrides it; 0
 * disables pacing (tests).
 */
const DEFAULT_BULK_INTERVAL_MS = 500;

function bulkIntervalMs(): number {
  const configured = process.env.EMAIL_SEND_INTERVAL_MS;
  if (configured === undefined || configured === "") {
    return DEFAULT_BULK_INTERVAL_MS;
  }
  const parsed = Number(configured);
  return Number.isFinite(parsed) && parsed >= 0
    ? parsed
    : DEFAULT_BULK_INTERVAL_MS;
}

// Next free send time. Shared by every bulk notice in this process, so two
// notices that overlap (a result plus a new round) still keep their spacing.
let nextBulkSlot = 0;

async function waitForBulkSlot(): Promise<void> {
  const interval = bulkIntervalMs();
  if (interval === 0) return;
  const now = Date.now();
  const slot = Math.max(now, nextBulkSlot);
  nextBulkSlot = slot + interval;
  if (slot > now) {
    await new Promise((resolve) => setTimeout(resolve, slot - now));
  }
}

/**
 * Sends the same notice to many people one email at a time, spaced out so a
 * whole club stays under Resend's per-second limit (a 429 is still retried
 * with backoff as a backstop). Fire-safe like sendEmail. Only for background
 * notices: user-facing emails (magic link, password reset) skip the pacing.
 */
export async function sendEmails(messages: EmailMessage[]): Promise<void> {
  for (const message of messages) {
    await waitForBulkSlot();
    await sendEmail(message);
  }
}

/** Notifies the site owner that a new account was created. */
export async function sendSignupNotification(user: {
  name: string;
  email: string;
}): Promise<void> {
  if (!isEmailDeliveryConfigured() || !ownerNotificationAddress()) return;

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

/**
 * Emails the magic-link sign-in URL to the person who requested it. Unlike
 * the owner notifications above this one is user-facing — the caller tells
 * the user "check your inbox" based on the boolean result — but it stays
 * fire-safe (never throws); the request route turns a `false` into a
 * retryable error message.
 */
export async function sendMagicLinkEmail(input: {
  to: string;
  /** Absolute verify URL, e.g. https://…/api/auth/magic-link/verify?token=… */
  url: string;
  expiresInMinutes: number;
}): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;

  return sendEmail({
    to: input.to,
    subject: "Your Hit a smash sign-in link",
    text: [
      "Sign in to Hit a smash with this one-time link:",
      "",
      input.url,
      "",
      `The link expires in ${input.expiresInMinutes} minutes and can only be used once.`,
      "If you didn't request it, you can safely ignore this email.",
    ].join("\n"),
    html: [
      `<p style="margin:0 0 12px">Hi,</p>`,
      `<p style="margin:0 0 16px">Use the button below to sign in to <strong>Hit a smash</strong>. The link expires in ${input.expiresInMinutes} minutes and can only be used once.</p>`,
      `<p style="margin:0 0 16px"><a href="${input.url}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">Sign in to Hit a smash</a></p>`,
      `<p style="margin:0 0 8px">Or paste this link into your browser:</p>`,
      `<p style="margin:0 0 16px"><a href="${input.url}">${input.url}</a></p>`,
      `<p style="margin:0;color:#6b7280">If you didn't request this link, you can safely ignore this email.</p>`,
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
  if (!isEmailDeliveryConfigured() || !ownerNotificationAddress()) return;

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

/**
 * Tells a club member the tournament's start date, set by an admin. Sent to
 * each active member's own address when the date is first set or changed.
 */
export function buildTournamentStartDateEmail(input: {
  to: string;
  clubName: string;
  tournamentTitle: string;
  /** Already formatted for display, e.g. "Saturday, June 14, 2025". */
  startsAtLabel: string;
  /** Absolute link to the tournament page. */
  url: string;
}): EmailMessage {
  const subject = `${input.tournamentTitle} starts ${input.startsAtLabel}`;

  return {
    to: input.to,
    subject,
    text: [
      `${input.tournamentTitle} (${input.clubName}) now has a start date:`,
      "",
      input.startsAtLabel,
      "",
      `Details and enrollment: ${input.url}`,
    ].join("\n"),
    html: [
      `<p style="margin:0 0 12px">Hi,</p>`,
      `<p style="margin:0 0 8px"><strong>${escapeHtml(input.tournamentTitle)}</strong> (${escapeHtml(input.clubName)}) now has a start date:</p>`,
      `<p style="margin:0 0 16px;font-size:18px"><strong>${escapeHtml(input.startsAtLabel)}</strong></p>`,
      `<p style="margin:0 0 16px"><a href="${input.url}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">View the tournament</a></p>`,
    ].join(""),
  };
}

/**
 * Emails the password-reset URL to the person who requested it. User-facing
 * and fire-safe like the magic link: the route turns a `false` into a
 * retryable error message.
 */
export async function sendPasswordResetEmail(input: {
  to: string;
  /** Absolute reset URL, e.g. https://…/reset-password?token=… */
  url: string;
  expiresInMinutes: number;
}): Promise<boolean> {
  if (!isEmailDeliveryConfigured()) return false;

  return sendEmail({
    to: input.to,
    subject: "Reset your Hit a smash password",
    text: [
      "Reset your Hit a smash password with this one-time link:",
      "",
      input.url,
      "",
      `The link expires in ${input.expiresInMinutes} minutes and can only be used once.`,
      "If you didn't request it, you can safely ignore this email — your password stays as it is.",
    ].join("\n"),
    html: [
      `<p style="margin:0 0 12px">Hi,</p>`,
      `<p style="margin:0 0 16px">Use the button below to reset your <strong>Hit a smash</strong> password. The link expires in ${input.expiresInMinutes} minutes and can only be used once.</p>`,
      `<p style="margin:0 0 16px"><a href="${input.url}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">Reset password</a></p>`,
      `<p style="margin:0 0 8px">Or paste this link into your browser:</p>`,
      `<p style="margin:0 0 16px"><a href="${input.url}">${input.url}</a></p>`,
      `<p style="margin:0;color:#6b7280">If you didn't request this, you can safely ignore this email — your password stays as it is.</p>`,
    ].join(""),
  });
}

export type ScheduledMatchLine = {
  /** e.g. "Round 1" or "Semifinal". */
  label: string;
  /** e.g. "with Sam vs Alex & Jo", or "Bye". */
  detail: string;
  /** Absolute link to the match page. */
  url: string;
};

const BUTTON_STYLE =
  "display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px";

/**
 * Tells a player what they're playing: sent when a tournament's matches are
 * drawn and when a new round or the knockout bracket is generated. Each match
 * line links to that match; the buttons go to the tournament, the bracket and
 * the player's own matches.
 */
export function buildMatchScheduleEmail(input: {
  to: string;
  subject: string;
  clubName: string;
  tournamentTitle: string;
  /** Lead sentence, e.g. "The draw is set." */
  heading: string;
  /** Already formatted for display; omitted when the tournament has no date. */
  startsAtLabel?: string | null;
  matches: ScheduledMatchLine[];
  /** Shown instead of a match list, e.g. "You're the reserve." */
  note?: string | null;
  tournamentUrl: string;
  bracketUrl: string;
  myMatchesUrl: string;
}): EmailMessage {
  const text = [
    input.heading,
    `${input.tournamentTitle} (${input.clubName})`,
    ...(input.startsAtLabel ? ["", `Starts: ${input.startsAtLabel}`] : []),
    "",
    ...(input.matches.length > 0
      ? [
          "Your matches:",
          ...input.matches.flatMap((m) => [
            `- ${m.label}: ${m.detail}`,
            `  ${m.url}`,
          ]),
        ]
      : []),
    ...(input.note ? [input.note] : []),
    "",
    `Tournament: ${input.tournamentUrl}`,
    `Bracket: ${input.bracketUrl}`,
    `All your matches: ${input.myMatchesUrl}`,
  ].join("\n");

  const html = [
    `<p style="margin:0 0 12px">Hi,</p>`,
    `<p style="margin:0 0 8px">${escapeHtml(input.heading)}</p>`,
    `<p style="margin:0 0 12px"><strong>${escapeHtml(input.tournamentTitle)}</strong> (${escapeHtml(input.clubName)})</p>`,
    ...(input.startsAtLabel
      ? [
          `<p style="margin:0 0 16px;font-size:18px"><strong>Starts ${escapeHtml(input.startsAtLabel)}</strong></p>`,
        ]
      : []),
    ...(input.matches.length > 0
      ? [
          `<p style="margin:0 0 8px"><strong>Your matches</strong></p>`,
          `<ul style="margin:0 0 16px;padding-left:20px">`,
          ...input.matches.map(
            (m) =>
              `<li style="margin:0 0 6px"><a href="${escapeHtml(m.url)}">${escapeHtml(m.label)}</a>: ${escapeHtml(m.detail)}</li>`,
          ),
          `</ul>`,
        ]
      : []),
    ...(input.note
      ? [`<p style="margin:0 0 16px">${escapeHtml(input.note)}</p>`]
      : []),
    `<p style="margin:0 0 8px"><a href="${escapeHtml(input.myMatchesUrl)}" style="${BUTTON_STYLE}">View my matches</a></p>`,
    `<p style="margin:0 0 16px"><a href="${escapeHtml(input.tournamentUrl)}">Tournament page</a> · <a href="${escapeHtml(input.bracketUrl)}">Bracket</a></p>`,
  ].join("");

  return { to: input.to, subject: input.subject, text, html };
}

/**
 * Tells an enrolled player that a draft draw is up for viewing. It's explicitly
 * not final: the admin can still change it before generating the real draw.
 */
export function buildDraftDrawEmail(input: {
  to: string;
  clubName: string;
  tournamentTitle: string;
  /** Personal line, e.g. "You're paired with Sam." */
  yourPlace: string;
  tournamentUrl: string;
}): EmailMessage {
  const subject = `${input.tournamentTitle}: draft draw is up`;
  const text = [
    "A draft draw has been published. It isn't final: the organiser may still change it before the schedule is generated.",
    `${input.tournamentTitle} (${input.clubName})`,
    "",
    input.yourPlace,
    "",
    `See the full draft: ${input.tournamentUrl}`,
  ].join("\n");
  const html = [
    `<p style="margin:0 0 12px">Hi,</p>`,
    `<p style="margin:0 0 8px">A draft draw has been published for <strong>${escapeHtml(input.tournamentTitle)}</strong> (${escapeHtml(input.clubName)}). It isn't final: the organiser may still change it before the schedule is generated.</p>`,
    `<p style="margin:0 0 16px;font-size:18px"><strong>${escapeHtml(input.yourPlace)}</strong></p>`,
    `<p style="margin:0 0 16px"><a href="${escapeHtml(input.tournamentUrl)}" style="${BUTTON_STYLE}">See the draft draw</a></p>`,
  ].join("");

  return { to: input.to, subject, text, html };
}

/**
 * Tells the players in a match that its result was recorded (or corrected).
 * Never sent to anyone outside the match.
 */
export function buildMatchResultEmail(input: {
  to: string;
  subject: string;
  clubName: string;
  tournamentTitle: string;
  /** e.g. "You won!" or "Result corrected: you lost." */
  headline: string;
  /** Score, who played, etc. — one line each. */
  details: string[];
  matchUrl: string;
  bracketUrl: string;
}): EmailMessage {
  const text = [
    `${input.headline} (${input.tournamentTitle}, ${input.clubName})`,
    "",
    ...input.details,
    "",
    `Match: ${input.matchUrl}`,
    `Bracket: ${input.bracketUrl}`,
  ].join("\n");

  const html = [
    `<p style="margin:0 0 12px">Hi,</p>`,
    `<p style="margin:0 0 8px;font-size:18px"><strong>${escapeHtml(input.headline)}</strong></p>`,
    `<p style="margin:0 0 12px;color:#6b7280">${escapeHtml(input.tournamentTitle)} (${escapeHtml(input.clubName)})</p>`,
    ...input.details.map(
      (line) => `<p style="margin:0 0 6px">${escapeHtml(line)}</p>`,
    ),
    `<p style="margin:16px 0 8px"><a href="${escapeHtml(input.matchUrl)}" style="${BUTTON_STYLE}">View the match</a></p>`,
    `<p style="margin:0 0 16px"><a href="${escapeHtml(input.bracketUrl)}">Bracket</a></p>`,
  ].join("");

  return { to: input.to, subject: input.subject, text, html };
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
