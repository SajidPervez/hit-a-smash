"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { getSafeNextPath } from "@/lib/safeNavigation";
import SocialSignInButtons, {
  socialErrorText,
} from "@/components/SocialSignInButtons";
import Turnstile from "@/components/Turnstile";
import BotGuardFields from "@/components/BotGuardFields";
import BrandMark, { BrandTagline } from "@/components/BrandMark";
import BrandPillars from "@/components/BrandPillars";
import TypewriterText from "@/components/TypewriterText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import homeBackground from "../../../images/home-bg.png";

/** Seconds before "Resend link" becomes available again after a send. */
const RESEND_COOLDOWN_SECONDS = 60;

type MagicLinkProps = {
  enabled: boolean;
  formIssuedAt: number;
};

export default function LoginForm({
  social = { google: false },
  magicLink = { enabled: false, formIssuedAt: 0 },
  turnstileSiteKey,
}: {
  social?: { google: boolean };
  magicLink?: MagicLinkProps;
  /** Cloudflare Turnstile site key; absent = no widget (local dev). */
  turnstileSiteKey?: string | null;
}) {
  return (
    <Suspense fallback={null}>
      <LoginFormInner
        social={social}
        magicLink={magicLink}
        turnstileSiteKey={turnstileSiteKey}
      />
    </Suspense>
  );
}

function LoginFormInner({
  social,
  magicLink,
  turnstileSiteKey,
}: {
  social: { google: boolean };
  magicLink: MagicLinkProps;
  turnstileSiteKey?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = getSafeNextPath(next);
  const socialError = searchParams.get("error");
  const socialMessage = searchParams.get("message");

  // Password sign-in is the default path; "Email me a sign-in link instead"
  // switches the same single form into passwordless mode. The email field is
  // shared and its value survives mode switches and failed submissions.
  const [mode, setMode] = useState<"password" | "link">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Errors live beside their controls: credentials under the password field,
  // form-level problems (rate limits, send failures) above the widget, and
  // Turnstile problems under the widget.
  const [credentialError, setCredentialError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  // Passwordless success state: destination email, edit option, resend
  // cooldown.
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

  /** Bumps the widget for a fresh token after a consumed/failed attempt. */
  function resetTurnstile() {
    setTurnstileToken(null);
    setTurnstileResetKey((key) => key + 1);
  }

  function applyFailure(response: Response, mode: "password" | "link") {
    return response.json().catch(() => null).then(
      (body: { error?: unknown; verificationFailed?: boolean } | null) => {
        const message =
          typeof body?.error === "string" ? body.error : "Could not sign in";
        if (body?.verificationFailed) {
          setTurnstileError(
            "Verification failed or expired. A new check is loading — try again.",
          );
        } else if (response.status === 401 && mode === "password") {
          setCredentialError(message);
        } else {
          setFormError(message);
        }
        // Tokens are single-use; every failed attempt needs a fresh widget.
        resetTurnstile();
      },
    );
  }

  /** Password sign-in — the default path. */
  async function submitPassword() {
    setCredentialError(null);
    setFormError(null);
    setTurnstileError(null);
    setSubmitting(true);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        turnstileToken: turnstileToken ?? undefined,
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      await applyFailure(response, "password");
      return;
    }

    resetTurnstile();
    router.push(safeNext);
    router.refresh();
  }

  /**
   * Requests a one-time sign-in link. Used by the form (passwordless mode)
   * and the Resend button on the success state — entered values survive
   * failures either way.
   */
  async function sendLink(emailAddress: string, formData?: FormData) {
    setFormError(null);
    setTurnstileError(null);
    setSubmitting(true);

    const response = await fetch("/api/auth/magic-link/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: emailAddress,
        next: next ?? undefined,
        website: String(formData?.get("website") ?? ""),
        formIssuedAt: Number(
          formData?.get("formIssuedAt") ?? magicLink.formIssuedAt,
        ),
        turnstileToken: turnstileToken ?? undefined,
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      await applyFailure(response, "link");
      return;
    }

    resetTurnstile();
    const body = (await response.json().catch(() => null)) as {
      sent?: boolean;
      devLink?: string;
    } | null;
    setSentTo(emailAddress);
    setDevLink(typeof body?.devLink === "string" ? body.devLink : null);
    setResendAvailableAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (mode === "password") {
      await submitPassword();
      return;
    }
    // Hidden-captcha values are read straight off the DOM so a bot that sets
    // input values programmatically (without firing input events) is caught.
    await sendLink(email, new FormData(e.currentTarget));
  }

  const signupHref = next
    ? `/signup?next=${encodeURIComponent(safeNext)}`
    : "/signup";

  return (
    <main className="relative isolate min-h-[calc(100svh-3.5rem)] w-full overflow-hidden">
      <Image
        src={homeBackground}
        alt=""
        priority
        aria-hidden="true"
        // Width is capped so ultrawide viewports keep the same composition
        // as smaller screens (object-cover would otherwise re-crop the art
        // to fill a much wider, shorter box). Dark edges blend into the page.
        // Hidden on mobile: the small viewport shows mostly the card, so the
        // art adds visual noise behind it instead of atmosphere.
        className="pointer-events-none absolute inset-x-0 top-0 z-0 mx-auto hidden h-[45svh] w-full max-w-[1728px] object-cover object-[center_25%] opacity-40 saturate-125 brightness-110 [mask-image:linear-gradient(to_bottom,black_55%,transparent)] sm:block sm:opacity-50"
      />
      <div className="pointer-events-none absolute inset-0 z-[1] hidden bg-background/25 sm:block" />

      <div className="relative z-10 mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-6xl flex-col items-center gap-8 px-4 py-10 sm:px-6 lg:grid lg:grid-cols-[minmax(0,1fr)_420px] lg:items-center lg:gap-16">
        <div className="flex flex-col items-center gap-2 text-center lg:hidden">
          <BrandMark className="text-3xl" iconClassName="size-7" />
          <BrandTagline />
        </div>

        <div className="order-2 hidden flex-col gap-5 lg:order-1 lg:flex">
          <div className="flex flex-col gap-2.5">
            <BrandMark
              className="gap-2 text-4xl sm:text-5xl"
              iconClassName="size-7 sm:size-8"
            />
            <BrandTagline className="text-xs" />
          </div>
          <h1 className="font-heading text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Run skill-balanced tournaments your club will actually enjoy.
          </h1>
          <TypewriterText
            className="max-w-md font-medium text-primary"
            text="Set up a social tournament your club will talk about in minutes."
          />
          {/* The three pillars carry the product story — the bullets they
              replaced overlapped them, so no extra paragraph is needed. */}
          <BrandPillars className="max-w-md lg:max-w-none" />
        </div>

        <div className="order-1 flex w-full justify-center lg:order-2">
          <Card className="w-full max-w-[420px]">
            <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
              <BrandMark className="text-sm" iconClassName="size-4" />
              <CardTitle as="h2" className="text-2xl">
                Welcome back
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Sign in to your club and keep playing.
              </p>
            </CardHeader>
            <CardContent>
              {socialError && (
                <p
                  role="alert"
                  aria-live="polite"
                  className="mb-4 rounded-lg border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-sm text-gold"
                >
                  {socialErrorText(socialError, socialMessage)}
                </p>
              )}

              {sentTo ? (
                <div className="flex flex-col gap-4 pt-2">
                  <div
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-500"
                    role="status"
                    aria-live="polite"
                  >
                    Check your inbox — we sent a one-time sign-in link to{" "}
                    <strong>{sentTo}</strong>. It expires in 15 minutes.
                  </div>
                  {devLink && (
                    <p className="rounded-lg border border-dashed border-border px-3.5 py-2.5 text-xs text-muted-foreground">
                      Dev mode (no email credentials):{" "}
                      <a href={devLink} className="font-medium text-primary underline">
                        open the sign-in link
                      </a>
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
                    {/* Fixed-width so the ticking countdown never shifts the
                        row and re-triggers click stability checks. */}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-w-[13rem]"
                      disabled={resendInSeconds > 0 || submitting}
                      aria-busy={submitting}
                      onClick={() => {
                        void sendLink(sentTo);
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
                        // Back to the form with the email kept, so a typo is
                        // fixable without retyping.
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
                  onSubmit={handleSubmit}
                >
                  {/* Hidden-captcha fields — the honeypot plus the server-
                      minted render timestamp. In production these come along
                      with a verified Turnstile token; in development, where
                      no Turnstile keys exist, they stay the bot defense. */}
                  <BotGuardFields issuedAt={magicLink.formIssuedAt} />

                  <SocialSignInButtons
                    googleEnabled={social.google}
                    className="pt-2"
                    next={next ? safeNext : undefined}
                  />
                  {social.google && <OrDivider />}

                  <div className="flex flex-col gap-2">
                    <Label className="eyebrow" htmlFor="email">
                      Email
                    </Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>

                  {mode === "password" && (
                    <div className="flex flex-col gap-2">
                      <Label className="eyebrow" htmlFor="password">
                        Password
                      </Label>
                      <div className="relative">
                        <Input
                          id="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="current-password"
                          className="pr-14"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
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
                      <Link
                        href="/forgot-password"
                        className="w-fit text-sm text-muted-foreground hover:text-foreground"
                      >
                        Forgot password?
                      </Link>
                      {credentialError && (
                        <p className="text-sm text-destructive" role="alert" aria-live="polite">
                          {credentialError}
                        </p>
                      )}
                    </div>
                  )}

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

                  <Button
                    type="submit"
                    size="lg"
                    disabled={submitting}
                    aria-busy={submitting}
                  >
                    {submitting
                      ? mode === "password"
                        ? "Signing in…"
                        : "Sending link…"
                      : mode === "password"
                        ? "Sign in"
                        : "Email me a sign-in link"}
                  </Button>
                </form>
              )}

              {magicLink.enabled && !sentTo && (
                <div className="mt-5 border-t border-border pt-5">
                  <button
                    type="button"
                    className="mx-auto flex w-fit font-medium text-primary hover:underline"
                    onClick={() => {
                      setMode((current) =>
                        current === "password" ? "link" : "password",
                      );
                      setCredentialError(null);
                      setFormError(null);
                    }}
                  >
                    {mode === "password"
                      ? "Email me a sign-in link instead"
                      : "Use a password instead"}
                  </button>
                </div>
              )}

              <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
                New here?{" "}
                <Link
                  href={signupHref}
                  className="font-medium text-primary hover:underline"
                >
                  Create an account
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

function OrDivider() {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <span className="h-px flex-1 bg-border" />
      <span className="text-sm text-muted-foreground">or</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
