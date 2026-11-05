import { HeartIcon } from "lucide-react";

import { APP_TAGLINE } from "@/lib/brand";
import FeedbackDialog from "@/components/FeedbackDialog";
import ThemeToggle from "@/components/ThemeToggle";

export default function SiteFooter({
  userEmail,
  showThemeToggle = false,
}: {
  /** Signed-in email; feedback submissions attach it when present. */
  userEmail?: string | null;
  /** For pages without the nav (login, signup), where the toggle lives instead. */
  showThemeToggle?: boolean;
}) {
  return (
    <footer className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground">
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
      {/* Deliberately quiet — feedback stays discoverable without shouting.
          /85 keeps the quiet look while holding 4.5:1 WCAG AA contrast. */}
      <div className="text-xs text-muted-foreground/85">
        Found a bug or have an idea? <FeedbackDialog userEmail={userEmail ?? null} />
      </div>
      {showThemeToggle && <ThemeToggle />}
    </footer>
  );
}
