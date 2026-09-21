import { HeartIcon } from "lucide-react";
import FeedbackDialog from "@/components/FeedbackDialog";

export default function SiteFooter({
  userEmail,
}: {
  /** Signed-in email; feedback submissions attach it when present. */
  userEmail?: string | null;
}) {
  return (
    <footer className="flex flex-col items-center gap-2 py-4 text-sm text-muted-foreground">
      <div className="flex items-center justify-center gap-1.5">
        <HeartIcon
          className="size-4 fill-red-500 text-red-500"
          aria-hidden="true"
        />
        <span>badminton</span>
      </div>
      {/* Deliberately quiet — feedback stays discoverable without shouting. */}
      <div className="text-xs text-muted-foreground/60">
        Found a bug or have an idea? <FeedbackDialog userEmail={userEmail ?? null} />
      </div>
    </footer>
  );
}
