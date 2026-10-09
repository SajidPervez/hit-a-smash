"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Turnstile from "@/components/Turnstile";
import BrandMark from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/** Seconds before the resend button becomes available again after a send. */
const RESEND_COOLDOWN_SECONDS = 60;

/**
 * "Forgot password?" — requests a one-time reset email. The answer is a
 * generic success regardless of whether the address has a password account,
 * so the form can't be used to probe who is registered.
 */
export default function ForgotPasswordForm({
  turnstileSiteKey,
}: {
  turnstileSiteKey?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [resendAvailableAt, setResendAvailableAt] = useState(0);
  const [resendInSeconds, setResendInSeconds] = useState(0);

  useEffect(() => {
    if (resendAvailableAt === 0) return;
    const tick = () => {
      const remaining = Math.max(
        0,
        Math.ceil((resendAvailableAt - Date.now()) / 1000),
      );
      setResendInSeconds(remaining);
      if (remaining === 0) setResendAvailableAt(0);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [resendAvailableAt]);

  async function sendResetLink(emailAddress: string) {
    setFormError(null);
    setTurnstileError(null);
    setSubmitting(true);

    const response = await fetch("/api/auth/password-reset/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: emailAddress,
        turnstileToken: turnstileToken ?? undefined,
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as
        | { error?: unknown; verificationFailed?: boolean }
        | null;
      if (body?.verificationFailed) {
        setTurnstileError(
          "Verification failed or expired. A new check is loading — try again.",
        );
      } else {
        setFormError(
          typeof body?.error === "string"
            ? body.error
            : "Could not send the reset link",
        );
      }
      setTurnstileToken(null);
      setTurnstileResetKey((key) => key + 1);
      return;
    }

    setTurnstileToken(null);
    setTurnstileResetKey((key) => key + 1);
    const body = (await response.json().catch(() => null)) as {
      sent?: boolean;
      devLink?: string;
    } | null;
    setSentTo(emailAddress);
    setDevLink(typeof body?.devLink === "string" ? body.devLink : null);
    setResendAvailableAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
  }

  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-[420px]">
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <BrandMark className="text-sm" iconClassName="size-4" />
          <CardTitle as="h2" className="text-2xl">
            Reset your password
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Enter your email and we&apos;ll send a one-time reset link.
          </p>
        </CardHeader>
        <CardContent>
          {sentTo ? (
            <div className="flex flex-col gap-4 pt-2">
              <div
                className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-500"
                role="status"
                aria-live="polite"
              >
                If <strong>{sentTo}</strong> has a password account, a reset
                link is on its way. It expires in 30 minutes.
              </div>
              {devLink && (
                <p className="rounded-lg border border-dashed border-border px-3.5 py-2.5 text-xs text-muted-foreground">
                  Dev mode (no email credentials):{" "}
                  <a href={devLink} className="font-medium text-primary underline">
                    open the reset link
                  </a>
                </p>
              )}
              <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={resendInSeconds > 0 || submitting}
                  aria-busy={submitting}
                  onClick={() => {
                    void sendResetLink(sentTo);
                  }}
                >
                  {resendInSeconds > 0
                    ? `Resend available in ${resendInSeconds}s`
                    : "Resend link"}
                </Button>
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={() => {
                    // Back to the form with the email kept.
                    setSentTo(null);
                    setDevLink(null);
                  }}
                >
                  Edit email
                </button>
              </div>
            </div>
          ) : (
            <form
              className="flex flex-col gap-4 pt-2"
              onSubmit={(e) => {
                e.preventDefault();
                void sendResetLink(email);
              }}
            >
              <div className="flex flex-col gap-2">
                <Label className="eyebrow" htmlFor="reset-email">
                  Email
                </Label>
                <Input
                  id="reset-email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {formError && (
                <p className="text-sm text-destructive" role="alert" aria-live="polite">
                  {formError}
                </p>
              )}

              <Turnstile
                siteKey={turnstileSiteKey}
                onToken={setTurnstileToken}
                resetKey={turnstileResetKey}
              />
              {turnstileError && (
                <p className="-mt-2 text-sm text-destructive" role="alert" aria-live="polite">
                  {turnstileError}
                </p>
              )}

              <Button type="submit" size="lg" disabled={submitting} aria-busy={submitting}>
                {submitting ? "Sending link…" : "Send reset link"}
              </Button>
            </form>
          )}

          <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
            Remembered it?{" "}
            <Link href="/login" className="font-medium text-primary hover:underline">
              Back to sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
