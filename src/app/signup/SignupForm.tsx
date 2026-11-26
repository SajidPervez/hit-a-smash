"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { CheckIcon, XIcon, EyeIcon, EyeOffIcon } from "lucide-react";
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

/** Seconds before the resend button becomes available again after a send. */
const RESEND_COOLDOWN_SECONDS = 60;

type MagicLinkProps = {
  enabled: boolean;
  formIssuedAt: number;
};

export default function SignupForm({
  social = { google: false },
  magicLink = { enabled: false, formIssuedAt: 0 },
  formIssuedAt,
  turnstileSiteKey,
}: {
  social?: { google: boolean };
  magicLink?: MagicLinkProps;
  /** Server-minted render timestamp for the hidden-captcha timing check. */
  formIssuedAt: number;
  /** Cloudflare Turnstile site key; absent = no widget (local dev). */
  turnstileSiteKey?: string | null;
}) {
  return (
    <Suspense fallback={null}>
      <SignupFormInner
        social={social}
        magicLink={magicLink}
        formIssuedAt={formIssuedAt}
        turnstileSiteKey={turnstileSiteKey}
      />
    </Suspense>
  );
}

function SignupFormInner({
  social,
  magicLink,
  formIssuedAt,
  turnstileSiteKey,
}: {
  social: { google: boolean };
  magicLink: MagicLinkProps;
  formIssuedAt: number;
  turnstileSiteKey?: string | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = getSafeNextPath(next);
  const socialError = searchParams.get("error");
  const socialMessage = searchParams.get("message");

  // Password signup is the default; "Email me a sign-in link instead"
  // switches the same single form into passwordless mode (the account is
  // created when the emailed link is opened). One email field, no duplicate
  // form — the value survives mode switches and failed submissions.
  const [mode, setMode] = useState<"password" | "link">("password");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [turnstileError, setTurnstileError] = useState<string | null>(null);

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

  function resetTurnstile() {
    setTurnstileToken(null);
    setTurnstileError(null);
    setTurnstileResetKey((key) => key + 1);
  }

  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const passwordValid = hasMinLength && hasLetter && hasNumber;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setEmailError(null);
    setTurnstileError(null);
    if (mode === "password" && !passwordValid) {
      setError(
        "Password must be at least 8 characters and include both letters and numbers.",
      );
      return;
    }
    setSubmitting(true);

    // Hidden-captcha values are read straight off the DOM so a bot that sets
    // input values programmatically (without firing input events) is caught.
    const formData = new FormData(e.currentTarget);

    const response =
      mode === "password"
        ? await fetch("/api/auth/signup", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              name,
              email,
              password,
              website: String(formData.get("website") ?? ""),
              formIssuedAt: Number(formData.get("formIssuedAt")),
              turnstileToken: turnstileToken ?? undefined,
            }),
          })
        : await fetch("/api/auth/magic-link/request", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              email,
              next: next ?? undefined,
              website: String(formData.get("website") ?? ""),
              formIssuedAt: Number(formData.get("formIssuedAt")),
              turnstileToken: turnstileToken ?? undefined,
            }),
          });

    setSubmitting(false);

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: unknown;
        verificationFailed?: boolean;
      } | null;
      if (body?.verificationFailed) {
        setTurnstileError(
          "Verification failed or expired. A new check is loading — try again.",
        );
      } else if (response.status === 409) {
        // Duplicate email — beside the field it belongs to.
        setEmailError(
          typeof body?.error === "string" ? body.error : "Email already in use",
        );
      } else {
        setError(
          typeof body?.error === "string" ? body.error : "Could not sign up",
        );
      }
      // Tokens are single-use; a failed attempt needs a fresh widget.
      resetTurnstile();
      return;
    }

    resetTurnstile();

    if (mode === "link") {
      const body = (await response.json().catch(() => null)) as {
        sent?: boolean;
        devLink?: string;
      } | null;
      setSentTo(email);
      setDevLink(typeof body?.devLink === "string" ? body.devLink : null);
      setResendAvailableAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
      return;
    }

    // The root layout renders the nav from the session cookie; without a
    // refresh the client router reuses the logged-out layout it cached.
    router.push(safeNext);
    router.refresh();
  }

  async function sendLink(emailAddress: string, formData?: FormData) {
    setError(null);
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
          formData?.get("formIssuedAt") ?? formIssuedAt,
        ),
        turnstileToken: turnstileToken ?? undefined,
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as {
        error?: unknown;
        verificationFailed?: boolean;
      } | null;
      if (body?.verificationFailed) {
        setTurnstileError(
          "Verification failed or expired. A new check is loading — try again.",
        );
      } else {
        setError(
          typeof body?.error === "string"
            ? body.error
            : "Could not send the sign-in link",
        );
      }
      resetTurnstile();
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

  const loginHref = next
    ? `/login?next=${encodeURIComponent(safeNext)}`
    : "/login";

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
                Create your account
              </CardTitle>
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
                        row. */}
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
                <form className="flex flex-col gap-5 pt-6" onSubmit={handleSubmit}>
                  {/* Hidden-captcha fields — see LoginForm. */}
                  <BotGuardFields issuedAt={formIssuedAt} />

                  <SocialSignInButtons
                    googleEnabled={social.google}
                    className="pt-2"
                    next={next ? safeNext : undefined}
                  />
                  {social.google && (
                    <div className="flex items-center gap-3" aria-hidden="true">
                      <span className="h-px flex-1 bg-border" />
                      <span className="text-sm text-muted-foreground">or</span>
                      <span className="h-px flex-1 bg-border" />
                    </div>
                  )}

                  {mode === "password" && (
                    <div className="flex flex-col gap-2">
                      <Label className="eyebrow" htmlFor="name">
                        Name
                      </Label>
                      <Input
                        id="name"
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>
                  )}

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
                    {emailError && (
                      <p className="text-sm text-destructive" role="alert" aria-live="polite">
                        {emailError}
                      </p>
                    )}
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
                      {password.length > 0 && (
                        <ul
                          className="flex flex-col gap-1 text-xs"
                          aria-label="Password requirements"
                          aria-live="polite"
                        >
                          <PasswordRequirement met={hasMinLength}>
                            At least 8 characters
                          </PasswordRequirement>
                          <PasswordRequirement met={hasLetter && hasNumber}>
                            Includes letters and numbers
                          </PasswordRequirement>
                        </ul>
                      )}
                    </div>
                  )}

                  {error && (
                    <p
                      className="text-sm text-destructive"
                      role="alert"
                      aria-live="polite"
                    >
                      {error}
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
                        ? "Signing up…"
                        : "Sending link…"
                      : mode === "password"
                        ? "Sign up"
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
                      setEmailError(null);
                      setError(null);
                    }}
                  >
                    {mode === "password"
                      ? "Email me a sign-in link instead"
                      : "Use a password instead"}
                  </button>
                </div>
              )}

              <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link
                  href={loginHref}
                  className="font-medium text-primary hover:underline"
                >
                  Log in
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
function PasswordRequirement({
  met,
  children,
}: {
  met: boolean;
  children: React.ReactNode;
}) {
  return (
    <li
      data-met={met}
      className={`flex items-center gap-1.5 ${
        met ? "text-emerald-400" : "text-muted-foreground"
      }`}
    >
      {met ? (
        <CheckIcon className="size-3" aria-hidden="true" />
      ) : (
        <XIcon className="size-3" aria-hidden="true" />
      )}
      {children}
    </li>
  );
}