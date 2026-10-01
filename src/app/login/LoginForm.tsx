"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { getSafeNextPath } from "@/lib/safeNavigation";
import SocialSignInButtons, {
  socialErrorText,
} from "@/components/SocialSignInButtons";
import MagicLinkRequestForm from "@/components/MagicLinkRequestForm";
import BrandMark, { BrandTagline } from "@/components/BrandMark";
import BrandPillars from "@/components/BrandPillars";
import TypewriterText from "@/components/TypewriterText";

async function getLoginError(response: Response): Promise<string> {
  try {
    const body: unknown = JSON.parse(await response.text());
    if (
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
    ) {
      return body.error;
    }
  } catch {
    // The server may return an empty or non-JSON error response.
  }

  return "Could not log in";
}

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

export default function LoginForm({
  social = { google: false },
  magicLink = { enabled: false, formIssuedAt: 0 },
}: {
  social?: { google: boolean };
  magicLink?: MagicLinkProps;
}) {
  return (
    <Suspense fallback={null}>
      <LoginFormInner social={social} magicLink={magicLink} />
    </Suspense>
  );
}

function LoginFormInner({
  social,
  magicLink,
}: {
  social: { google: boolean };
  magicLink: MagicLinkProps;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = getSafeNextPath(next);
  const socialError = searchParams.get("error");
  const socialMessage = searchParams.get("message");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    setSubmitting(false);

    if (!response.ok) {
      setError(await getLoginError(response));
      return;
    }

    router.push(safeNext);
    router.refresh();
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
              <span className="eyebrow text-primary">MATCH CONTROL</span>
              <CardTitle as="h2" className="text-2xl">
                Welcome back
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
              <form className="flex flex-col gap-5 pt-6" onSubmit={handleSubmit}>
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

                <div className="flex flex-col gap-2">
                  <Label className="eyebrow" htmlFor="password">
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                {error && (
                  <p
                    id="login-error"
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
                  {submitting ? "Logging in…" : "Log in"}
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
                No account?{" "}
                <Link
                  href={signupHref}
                  className="font-medium text-primary hover:underline"
                >
                  Sign up
                </Link>
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}
