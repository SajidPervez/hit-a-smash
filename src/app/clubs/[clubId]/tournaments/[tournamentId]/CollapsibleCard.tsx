import { ChevronRightIcon } from "lucide-react";
import { Card } from "@/components/ui/card";

/**
 * A card whose body folds away behind its header, for the parts of a page that
 * matter now and then (admin tools, finished rounds, the roster) rather than
 * all the time. Native <details>, so it works without client JS, is keyboard
 * and screen-reader operable, and keeps whatever state the visitor left it in
 * across the page's background refreshes (the server only re-sends `open` when
 * its own default changes).
 */
export default function CollapsibleCard({
  title,
  meta,
  defaultOpen = false,
  id,
  children,
}: {
  title: React.ReactNode;
  /** Short status at the trailing edge, readable while the card is closed. */
  meta?: React.ReactNode;
  defaultOpen?: boolean;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <Card id={id} className="gap-0 py-0">
      <details open={defaultOpen} className="group/collapsible">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-(--card-spacing) py-3.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/60 [&::-webkit-details-marker]:hidden">
          <span className="flex shrink-0 items-center gap-2">
            <ChevronRightIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform group-open/collapsible:rotate-90 motion-reduce:transition-none"
            />
            <span className="eyebrow">{title}</span>
          </span>
          {meta && (
            <span
              className="min-w-0 truncate text-xs text-muted-foreground"
              title={typeof meta === "string" ? meta : undefined}
            >
              {meta}
            </span>
          )}
        </summary>
        <div className="px-(--card-spacing) pb-(--card-spacing)">{children}</div>
      </details>
    </Card>
  );
}
