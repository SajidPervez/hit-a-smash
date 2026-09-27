import { ZapIcon } from "lucide-react";

import { APP_TAGLINE, APP_WORDMARK } from "@/lib/brand";
import { cn } from "@/lib/utils";

/**
 * Shared brand lockup: bolt icon + all-caps wordmark in the brand font.
 * `wordmarkClassName` lets callers tune or hide the text per breakpoint —
 * e.g. the nav keeps the icon-only mark on mobile.
 */
export default function BrandMark({
  className,
  iconClassName = "size-4",
  wordmarkClassName,
  ...props
}: React.ComponentProps<"span"> & {
  iconClassName?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span
      {...props}
      className={cn(
        "inline-flex items-center gap-1.5 font-brand leading-none text-primary",
        className,
      )}
    >
      <ZapIcon aria-hidden="true" className={cn("shrink-0", iconClassName)} />
      <span className={cn("tracking-[0.04em]", wordmarkClassName)}>
        {APP_WORDMARK}
      </span>
    </span>
  );
}

/**
 * The tagline lockup: "PLAY. COMPETE. CONNECT." in wide-tracked mono.
 * Sits under the wordmark on auth heroes and in the footer.
 */
export function BrandTagline({
  className,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      {...props}
      className={cn(
        "font-mono text-[0.625rem] font-semibold uppercase tracking-[0.3em] text-muted-foreground",
        className,
      )}
    >
      {APP_TAGLINE}
    </p>
  );
}