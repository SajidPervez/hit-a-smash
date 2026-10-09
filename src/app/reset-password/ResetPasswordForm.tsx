"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { EyeIcon, EyeOffIcon } from "lucide-react";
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

/**
 * Sets a new password from a one-time reset link (?token=…). On success the
 * server starts a session and the person lands in the app; invalid, used, or
 * expired links get a clear message with a way to request a fresh one.
 */
export default function ResetPasswordPage({
  turnstileSiteKey,
}: {
  turnstileSiteKey?: string | null;
}) {
  return (
    <Suspense fallback={null}>
      <ResetPasswordFormInner turnstileSiteKey={turnstileSiteKey} />
    </Suspense>
  );
}

function ResetPasswordFormInner({
  turnstileSiteKey,
}: {
  turnstileSiteKey?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  // A short reset-page visit can outlast the token's validity window only in
  // Short reset-page visits can outlast the token's validity window only in
  // pathological cases, but expired tokens surface a friendly path back.
  const [expired, setExpired] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    setTurnstileError(null);

    if (password !== confirmPassword) {
      setFormError("The two passwords don't match");
      return;
    }

    setSubmitting(true);
    const response = await fetch("/api/auth/password-reset/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token,
        password,
        turnstileToken: turnstileToken ?? undefined,
      }),
    });
    setSubmitting(false);

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as
        | { error?: unknown; verificationFailed?: boolean; expired?: boolean }
        | null;
      if (body?.verificationFailed) {
        setTurnstileError(
          "Verification failed or expired. A new check is loading — try again.",
        );
      } else if (body?.expired) {
        setExpired(true);
        setFormError(
          typeof body.error === "string"
            ? body.error
            : "That reset link has expired",
        );
      } else {
        setFormError(
          typeof body?.error === "string"
            ? body.error
            : "Could not reset the password",
        );
      }
      setTurnstileToken(null);
      setTurnstileResetKey((key) => key + 1);
      return;
    }

    // The confirm endpoint starts a session; into the app directly.
    router.push("/");
    router.refresh();
  }

  return (
    <main className="flex min-h-[calc(100svh-3.5rem)] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-[420px]">
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <BrandMark className="text-sm" iconClassName="size-4" />
          <CardTitle as="h2" className="text-2xl">
            Set a new password
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Choose a password with at least 8 characters including letters and
            numbers.
          </p>
        </CardHeader>
        <CardContent>
          {!token || expired ? (
            <div className="flex flex-col gap-4 pt-2">
              <p
                className="rounded-lg border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-sm text-gold"
                role="alert"
                aria-live="polite"
              >
                {!token
                  ? "This page needs a reset link — request one to continue."
                  : "That reset link has expired or was already used."}
              </p>
              <Link
                href="/forgot-password"
                className="w-fit font-medium text-primary hover:underline"
              >
                Request a new reset link
              </Link>
            </div>
          ) : (
            <form
              className="flex flex-col gap-4 pt-2"
              onSubmit={handleSubmit}
            >
              <div className="flex flex-col gap-2">
                <Label className="eyebrow" htmlFor="new-password">
                  New password
                </Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    className="pr-14"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOffIcon className="size-4" aria-hidden="true" />
                    ) : (
                      <EyeIcon className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <Label className="eyebrow" htmlFor="confirm-password">
                  Confirm new password
                </Label>
                <Input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
                {submitting ? "Resetting…" : "Reset password"}
              </Button>
            </form>
          )}

          <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
            <Link href="/login" className="font-medium text-primary hover:underline">
              Back to sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
