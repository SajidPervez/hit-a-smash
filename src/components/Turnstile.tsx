"use client";

import { useEffect, useRef } from "react";

/**
 * Cloudflare Turnstile widget in Managed mode. Renders nothing when no site
 * key is configured (local development) — the parent forms only require a
 * token when this component actually rendered one.
 *
 * Cloudflare's Managed mode decides whether a checkbox is shown based on
 * visitor risk, so most humans never interact with it; the widget reserves
 * its height to avoid layout jumps. Tokens are single-use server-side: after
 * a failed submission the parent bumps `resetKey`, which resets the widget
 * for a fresh token while the entered email/password stay untouched.
 */

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SCRIPT_ID = "cf-turnstile-script";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
      remove: (id: string) => void;
    };
  }
}

export default function Turnstile({
  siteKey,
  onToken,
  resetKey = 0,
  className,
}: {
  siteKey?: string | null;
  onToken: (token: string | null) => void;
  /** Bump to reset the widget (fresh token) after a failed attempt. */
  resetKey?: number;
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const siteKeyRef = useRef(siteKey);
  // Keep the latest callbacks/props reachable from the Turnstile callbacks
  // (which are registered once) without re-rendering the widget.
  useEffect(() => {
    onTokenRef.current = onToken;
    siteKeyRef.current = siteKey;
  }, [onToken, siteKey]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;

    function renderWidget() {
      if (
        cancelled ||
        !containerRef.current ||
        !window.turnstile ||
        widgetIdRef.current !== null
      ) {
        return;
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKeyRef.current,
        theme: "dark",
        callback: (token: string) => onTokenRef.current(token),
        "expired-callback": () => onTokenRef.current(null),
        "error-callback": () => onTokenRef.current(null),
      });
    }

    if (window.turnstile) {
      renderWidget();
      return () => {
        cancelled = true;
      };
    }

    let script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener("load", renderWidget);
    return () => {
      cancelled = true;
      script?.removeEventListener("load", renderWidget);
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null && window.turnstile) {
      window.turnstile.reset(widgetIdRef.current);
      onTokenRef.current(null);
    }
  }, [resetKey]);

  if (!siteKey) return null;

  return (
    <div
      ref={containerRef}
      className={className ?? "min-h-[65px]"}
      aria-label="Spam protection"
    />
  );
}
