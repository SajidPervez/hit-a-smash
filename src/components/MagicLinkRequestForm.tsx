"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { MailIcon } from "lucide-react";
import BotGuardFields from "@/components/BotGuardFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * "Passwordless" sign-in/sign-up: the visitor leaves their email, we send a
 * one-time magic link, and clicking it starts a session (creating the account
 * if the email is new). The same form serves both purposes, so it appears on
 * the login and signup pages alike.
 *
 * In local development without Resend credentials the API responds with a
 * devLink, which is rendered here so the flow stays clickable end to end.
 */
export default function MagicLinkRequestForm({
  formIssuedAt,
  className,
}: {
  formIssuedAt: number;
  className?: string;
}) {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    // Hidden-captcha values are read straight off the DOM so a bot that sets
    // input values programmatically (without firing input events) is caught.
    const formData = new FormData(e.currentTarget);

    const response = await fetch("/api/auth/magic-link/request", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email,
        // JSON.stringify drops undefined keys, so no next param is sent at
        // all when the page wasn't reached with one.
        next: next ?? undefined,
        website: String(formData.get("website") ?? ""),
        formIssuedAt: Number(formData.get("formIssuedAt")),
      }),
    });

    setSubmitting(false);
    const body = (await response.json().catch(() => null)) as {
      sent?: boolean;
      devLink?: string;
      message?: string;
      error?: unknown;
    } | null;

    if (!response.ok) {
      setError(
        typeof body?.error === "string"
          ? body.error
          : "Could not send the sign-in link",
      );
      return;
    }

    setSentTo(email);
    setDevLink(typeof body?.devLink === "string" ? body.devLink : null);
  }

  if (sentTo) {
    return (
      <div className={className}>
        <div
          className="mb-5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-3 text-sm text-emerald-500"
          role="status"
          aria-live="polite"
        >
          Check your inbox — we sent a one-time sign-in link to{" "}
          <strong>{sentTo}</strong>. It expires in 15 minutes.
        </div>
        {devLink && (
          <p className="mb-5 rounded-lg border border-dashed border-border px-3.5 py-2.5 text-xs text-muted-foreground">
            Dev mode (no email credentials):{" "}
            <a href={devLink} className="font-medium text-primary underline">
              open the sign-in link
            </a>
          </p>
        )}
        <p className="text-center text-sm text-muted-foreground">
          Didn&apos;t get it?{" "}
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => {
              setSentTo(null);
              setDevLink(null);
            }}
          >
            Try again
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="mb-4 flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="eyebrow">or continue with email</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <label className="sr-only" htmlFor="magic-link-email">
            Email
          </label>
          <Input
            id="magic-link-email"
            type="email"
            placeholder="you@example.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <BotGuardFields issuedAt={formIssuedAt} />

        {error && (
          <p className="text-sm text-destructive" role="alert" aria-live="polite">
            {error}
          </p>
        )}

        <Button type="submit" variant="outline" disabled={submitting} aria-busy={submitting}>
          <MailIcon className="size-4" aria-hidden="true" />
          {submitting ? "Sending link…" : "Email me a sign-in link"}
        </Button>
      </form>
    </div>
  );
}
