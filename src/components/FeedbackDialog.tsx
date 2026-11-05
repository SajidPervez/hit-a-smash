"use client";

import { useState } from "react";
import { toJpeg } from "html-to-image";
import {
  CheckIcon,
  CircleAlertIcon,
  LoaderIcon,
  MessageSquareIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type FeedbackType = "BUG" | "FEATURE" | "OTHER";

const FEEDBACK_TYPES: { value: FeedbackType; label: string }[] = [
  { value: "BUG", label: "Bug" },
  { value: "FEATURE", label: "Feature" },
  { value: "OTHER", label: "Other" },
];

/** Give the capture a moment, then give up — feedback still sends without it. */
const CAPTURE_TIMEOUT_MS = 10000;

export default function FeedbackDialog({
  userEmail,
}: {
  /** Signed-in email, when available; otherwise the form asks for one. */
  userEmail: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<FeedbackType>("BUG");
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [captureFailed, setCaptureFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (nextOpen) {
      // Every visit starts from a clean form.
      setType("BUG");
      setMessage("");
      setEmail("");
      setScreenshot(null);
      setCaptureFailed(false);
      setSubmitted(false);
      setError(null);
      void capturePage();
    }
  }

  /** Snapshots the visible part of the page, excluding this dialog itself. */
  async function capturePage() {
    setCapturing(true);
    try {
      // Cap the longest side at 1280px so the JPEG (and its base64 payload)
      // stays email- and DB-friendly.
      const captureWidth = window.innerWidth;
      const captureHeight = window.innerHeight;
      const pixelRatio = Math.min(1, 1280 / Math.max(captureWidth, captureHeight));
      const dataUrl = await withTimeout(
        toJpeg(document.body, {
          quality: 0.7,
          pixelRatio,
          width: captureWidth,
          height: captureHeight,
          // The dialog is portaled into <body>; leave it out of the picture
          // so the snapshot shows the page the user was looking at.
          filter: (node) =>
            !(
              node instanceof Element &&
              node.closest("[data-feedback-skip-capture]")
            ),
          // Whatever the current theme paints behind the page.
          backgroundColor: getComputedStyle(document.body).backgroundColor,
          // foreignObject renders the clone inside a fixed box; shifting the
          // page up by the scroll offset reproduces the user's viewport.
          style: {
            margin: "0",
            transform: `translateY(-${window.scrollY}px)`,
          },
        }),
        CAPTURE_TIMEOUT_MS,
      );
      setScreenshot(dataUrl);
    } catch {
      setCaptureFailed(true);
    } finally {
      setCapturing(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type,
          message: message.trim(),
          // Signed-in users are identified server-side from the session.
          email: userEmail ? undefined : email.trim() || undefined,
          pageUrl: window.location.href,
          screenshot: screenshot ?? undefined,
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: unknown;
        } | null;
        setError(
          typeof body?.error === "string"
            ? body.error
            : "Could not send your feedback. Please try again.",
        );
        return;
      }

      setSubmitted(true);
    } catch {
      setError(
        "Could not send your feedback. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger
        className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground/85 underline-offset-4 transition-colors outline-none hover:text-muted-foreground hover:underline focus-visible:text-muted-foreground"
      >
        <MessageSquareIcon className="size-3.5" aria-hidden="true" />
        Send feedback
      </DialogTrigger>

      <DialogContent
        // Marked so the page capture excludes the open dialog itself.
        data-feedback-skip-capture=""
      >
        {submitted ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckIcon className="size-5" aria-hidden="true" />
            </span>
            <p className="font-medium">Thanks — feedback sent!</p>
            <p className="text-sm text-muted-foreground">
              We take every report and idea seriously.
            </p>
            <DialogClose render={<Button className="mt-2" />}>
              Done
            </DialogClose>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>Send feedback</DialogTitle>
              <DialogDescription>
                Spotted a bug, or missing a feature? Tell us — it goes straight
                to the team.
              </DialogDescription>
            </DialogHeader>

            <div className="mt-4 flex flex-col gap-4">
              <div className="flex flex-col gap-2">
                <Label className="eyebrow">What is it about?</Label>
                <div
                  className="flex gap-2"
                  role="radiogroup"
                  aria-label="Feedback type"
                >
                  {FEEDBACK_TYPES.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={type === option.value}
                      onClick={() => setType(option.value)}
                      className={cn(
                        "flex-1 cursor-pointer rounded-md border px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
                        type === option.value
                          ? "border-primary/60 bg-primary/15 text-primary"
                          : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label className="eyebrow" htmlFor="feedback-message">
                  Comments
                </Label>
                <Textarea
                  id="feedback-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="What happened, or what would you like to see?"
                  required
                  maxLength={5000}
                  className="min-h-24"
                />
              </div>

              {!userEmail && (
                <div className="flex flex-col gap-2">
                  <Label className="eyebrow" htmlFor="feedback-email">
                    Your email{" "}
                    <span className="normal-case tracking-normal text-muted-foreground/85">
                      (optional — so we can reply)
                    </span>
                  </Label>
                  <Input
                    id="feedback-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
              )}

              <div className="flex flex-col gap-2">
                <span className="eyebrow text-muted-foreground">
                  Page snapshot
                </span>
                {capturing ? (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <LoaderIcon
                      className="size-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    Capturing this page…
                  </p>
                ) : screenshot ? (
                  <div className="flex items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element -- preview of the data-URL snapshot produced in this component */}
                    <img
                      src={screenshot}
                      alt="Snapshot of the page you were viewing"
                      className="max-h-20 w-auto max-w-[60%] rounded-md border border-border object-cover object-top"
                    />
                    <button
                      type="button"
                      onClick={() => setScreenshot(null)}
                      className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      <XIcon className="size-3" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                ) : captureFailed ? (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    <CircleAlertIcon className="size-3.5" aria-hidden="true" />
                    Snapshot not available — your comments will still be sent.
                  </p>
                ) : null}
              </div>

              {error && (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              )}
            </div>

            <DialogFooter className="mt-5">
              <DialogClose
                render={<Button variant="outline" type="button" />}
              >
                Cancel
              </DialogClose>
              <Button type="submit" disabled={submitting} aria-busy={submitting}>
                {submitting ? "Sending…" : "Send feedback"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timed out")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}
