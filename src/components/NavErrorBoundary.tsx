"use client";

import { catchError, type ErrorInfo } from "next/error";
import { Button } from "@/components/ui/button";

/**
 * Error boundary around the site navigation.
 *
 * The root layout renders AppNav directly, and app/error.tsx does not wrap
 * the root layout itself — without this boundary a crash inside the nav
 * (e.g. a dropdown render error) replaces the entire page with Next's bare
 * global-error interstitial. With it, the page content stays usable and the
 * nav row offers a retry.
 */
function NavErrorFallback(
  _props: Record<string, unknown>,
  { retry }: ErrorInfo,
) {
  return (
    <div className="border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <span className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-destructive">
          Navigation hit a snag
        </span>
        <Button size="sm" onClick={() => retry()}>
          Try again
        </Button>
      </div>
    </div>
  );
}

const NavErrorBoundary = catchError(NavErrorFallback);

export default NavErrorBoundary;