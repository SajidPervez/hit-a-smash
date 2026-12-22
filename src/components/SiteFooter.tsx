import Link from "next/link";
import { HeartIcon } from "lucide-react";

import { APP_TAGLINE } from "@/lib/brand";
import FeedbackDialog from "@/components/FeedbackDialog";

export default function SiteFooter({
  userEmail,
  showPublicLinks = false,
}: {
  /** Signed-in email; feedback submissions attach it when present. */
  userEmail?: string | null;
  /** Links to the public tool and guide, for visitors who are not signed in. */
  showPublicLinks?: boolean;
}) {
  return (
    <footer className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground print:hidden">
      {/* Brand tagline, kept deliberately quiet to match the footer. */}
      <p className="font-mono text-[0.625rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground/70">
        {APP_TAGLINE}
      </p>
      <div className="flex items-center justify-center gap-1.5">
        <HeartIcon
          className="size-4 fill-red-500 text-red-500"
          aria-hidden="true"
        />
        <span>badminton</span>
      </div>
      {showPublicLinks && (
        <nav
          aria-label="Free tools and guides"
          className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs"
        >
          <Link
            href="/badminton-bracket-generator"
            className="text-muted-foreground/85 underline-offset-4 hover:text-foreground hover:underline"
          >
            Free badminton bracket generator
          </Link>
          <Link
            href="/how-to-run-a-badminton-tournament"
            className="text-muted-foreground/85 underline-offset-4 hover:text-foreground hover:underline"
          >
            How to run a badminton tournament
          </Link>
        </nav>
      )}
      {/* Deliberately quiet — feedback stays discoverable without shouting.
          /85 keeps the quiet look while holding 4.5:1 WCAG AA contrast. */}
      <div className="text-xs text-muted-foreground/85">
        Found a bug or have an idea? <FeedbackDialog userEmail={userEmail ?? null} />
      </div>
    </footer>
  );
}
