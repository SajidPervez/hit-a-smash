"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { getSafeNextPath } from "@/lib/safeNavigation";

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
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function LoginForm() {
  return (
    <Suspense fallback={null}>
      <LoginFormInner />
    </Suspense>
  );
}

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const safeNext = getSafeNextPath(next);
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
    <main className="mx-auto grid min-h-[calc(100vh-4rem)] w-full max-w-5xl grid-cols-1 items-center gap-10 px-4 py-8 sm:px-6 lg:grid-cols-2 lg:gap-16">
      <div className="flex flex-col gap-4 lg:pr-8">
        <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Hit-a-Smash
        </span>
        <h1 className="text-3xl font-semibold text-balance sm:text-4xl">
          Run skill-balanced tournaments your club will actually enjoy.
        </h1>
        <p className="text-muted-foreground">
          Singles, doubles, and team brackets — seeded automatically, scored
          in real time.
        </p>
      </div>

      <div className="flex justify-center lg:justify-end">
        <Card className="w-full max-w-[400px]">
          <CardHeader>
            <CardTitle as="h2" className="text-2xl">
              Log in to your account
            </CardTitle>
            <CardDescription>
              Enter your email and password to continue to Hit-a-Smash.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form className="flex flex-col gap-6" onSubmit={handleSubmit}>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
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
                <Label htmlFor="password">Password</Label>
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

              <Button type="submit" disabled={submitting} aria-busy={submitting}>
                {submitting ? "Logging in…" : "Log in"}
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                No account?{" "}
                <Link href={signupHref} className="underline">
                  Sign up
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
