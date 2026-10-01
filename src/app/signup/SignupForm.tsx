"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { CheckIcon, XIcon } from "lucide-react";
import { getSafeNextPath } from "@/lib/safeNavigation";
import SocialSignInButtons, {
  socialErrorText,
} from "@/components/SocialSignInButtons";
import MagicLinkRequestForm from "@/components/MagicLinkRequestForm";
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

type MagicLinkProps = {
  enabled: boolean;
  formIssuedAt: number;
};

export default function SignupForm({
  social = { google: false },
  magicLink = { enabled: false, formIssuedAt: 0 },
  formIssuedAt,
}: {
  social?: { google: boolean };
  magicLink?: MagicLinkProps;
  /** Server-minted render timestamp for the hidden-captcha timing check. */
  formIssuedAt: number;
}) {
  return (
    <Suspense fallback={null}>
      <SignupFormInner
        social={social}
        magicLink={magicLink}
        formIssuedAt={formIssuedAt}
      />
    </Suspense>
  );
}

function SignupFormInner({
  social,
  magicLink,
  formIssuedAt,
}: {
  social: { google: boolean };
  magicLink: MagicLinkProps;
  formIssuedAt: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = getSafeNextPath(next);
  const socialError = searchParams.get("error");
  const socialMessage = searchParams.get("message");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const passwordValid = hasMinLength && hasLetter && hasNumber;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!passwordValid) {
      setError(
        "Password must be at least 8 characters and include both letters and numbers.",
      );
      return;
    }
    setSubmitting(true);

    // Hidden-captcha values are read straight off the DOM so a bot that sets
    // input values programmatically (without firing input events) is caught.
    const formData = new FormData(e.currentTarget);

    const response = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password,
        website: String(formData.get("website") ?? ""),
        formIssuedAt: Number(formData.get("formIssuedAt")),
      }),
    });

    setSubmitting(false);

    if (!response.ok) {
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not sign up",
      );
      return;
    }

    // The root layout renders the nav from the session cookie; without a
    // refresh the client router reuses the logged-out layout it cached.
    router.push(safeNext);
    router.refresh();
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
              <span className="eyebrow text-primary">NEW PLAYER</span>
              <CardTitle as="h2" className="text-2xl">
                Create your account
              </CardTitle>
            </CardHeader>
            <CardContent>
              {socialError && (
                <p
                  role="alert"
                  aria-live="polite"
                  className="mt-4 rounded-lg border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-sm text-gold"
                >
                  {socialErrorText(socialError, socialMessage)}
                </p>
              )}
              <form className="flex flex-col gap-5 pt-6" onSubmit={handleSubmit}>
                <BotGuardFields issuedAt={formIssuedAt} />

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

                <div className="flex flex-col gap-2">
                  <Label className="eyebrow" htmlFor="email">
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label className="eyebrow" htmlFor="password">
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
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

                {error && (
                  <p
                    className="text-sm text-destructive"
                    role="alert"
                    aria-live="polite"
                  >
                    {error}
                  </p>
                )}

                <Button
                  type="submit"
                  size="lg"
                  disabled={submitting}
                  aria-busy={submitting}
                >
                  {submitting ? "Signing up…" : "Sign up"}
                </Button>
              </form>

              <SocialSignInButtons
                googleEnabled={social.google}
                className="mt-5 border-t border-border pt-5"
              />

              {magicLink.enabled && (
                <MagicLinkRequestForm
                  formIssuedAt={magicLink.formIssuedAt}
                  className="mt-5 border-t border-border pt-5"
                />
              )}

              <p className="text-center text-sm text-muted-foreground">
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
