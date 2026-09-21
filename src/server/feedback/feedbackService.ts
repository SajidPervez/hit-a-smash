import { prisma } from "@/lib/prisma";
import {
  notifyInBackground,
  sendFeedbackNotification,
} from "@/server/email/emailService";

export type FeedbackInput = {
  type: "BUG" | "FEATURE" | "OTHER";
  message: string;
  userId: string | null;
  /** Signed-in email, or the contact email the visitor typed in. */
  userEmail: string | null;
  userName: string | null;
  pageUrl: string | null;
  userAgent: string | null;
  /** JPEG data URL of the captured page; null when capture failed. */
  screenshotDataUrl: string | null;
};

/**
 * Persists a feedback submission and notifies the site owner by email.
 * Persistence happens first and is authoritative — if the email can't be
 * sent the feedback is still saved for later lookup.
 */
export async function createFeedback(input: FeedbackInput): Promise<string> {
  const feedback = await prisma.feedback.create({
    data: {
      type: input.type,
      message: input.message,
      userEmail: input.userEmail,
      pageUrl: input.pageUrl,
      userAgent: input.userAgent,
      screenshot: input.screenshotDataUrl,
      userId: input.userId,
    },
  });

  notifyInBackground(() =>
    sendFeedbackNotification({
      type: input.type,
      message: input.message,
      userEmail: input.userEmail,
      userName: input.userName,
      pageUrl: input.pageUrl,
      userAgent: input.userAgent,
      screenshotDataUrl: input.screenshotDataUrl,
    }),
  );

  return feedback.id;
}
