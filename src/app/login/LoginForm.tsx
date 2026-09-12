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
    <div className="auth-page">
      <div className="auth-shell">
        <div className="auth-hero">
          <span className="auth-hero-brand">HIT-A-SMASH</span>
          <h1 className="auth-hero-headline">
            Run skill-balanced tournaments your club will actually enjoy.
          </h1>
          <p className="auth-hero-sub">
            Singles, doubles, and team brackets — seeded automatically,
            scored in real time.
          </p>
        </div>

        <div className="auth-form-panel">
          <Card className="w-full max-w-[380px] border-none p-0 shadow-none">
            <CardHeader className="px-0">
              <CardTitle className="text-xl">Log in</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                {error && <p className="error-text">{error}</p>}

                <Button type="submit" disabled={submitting} aria-busy={submitting}>
                  {submitting ? "Logging in…" : "Log in"}
                </Button>
                <p className="muted text-center">
                  No account? <Link href={signupHref}>Sign up</Link>
                </p>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
