"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";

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
      const body = await response.json();
      setError(
        typeof body.error === "string" ? body.error : "Could not log in",
      );
      return;
    }

    router.push(next || "/");
  }

  const signupHref = next
    ? `/signup?next=${encodeURIComponent(next)}`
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
          <form className="card" onSubmit={handleSubmit}>
            <h1>Log in</h1>

            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error && <p className="error-text">{error}</p>}

            <button type="submit" disabled={submitting} aria-busy={submitting}>
              {submitting ? "Logging in…" : "Log in"}
            </button>
            <p className="muted" style={{ textAlign: "center" }}>
              No account? <Link href={signupHref}>Sign up</Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
