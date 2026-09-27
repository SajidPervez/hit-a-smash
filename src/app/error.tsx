"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

/**
 * Route-segment error boundary (app/error.tsx convention).
 *
 * Without this file, any uncaught error while rendering a page replaces the
 * whole document with Next's built-in global-error interstitial. This keeps
 * the app's chrome and gives the user a retry plus an error ID that matches
 * the server-side logs.
 */
export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6">
      <Card>
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <CardTitle as="h2" className="text-2xl">
            Something went wrong
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pt-6">
          <p className="text-sm text-muted-foreground">
            This part of Hit a smash hit an unexpected error. Trying again
            usually fixes it — your scores and tournaments are safe.
          </p>
          {error.digest ? (
            <p className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-muted-foreground">
              Error ID: {error.digest}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => retry()}>Try again</Button>
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              Back to home
            </Link>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}