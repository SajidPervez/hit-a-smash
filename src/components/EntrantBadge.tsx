import ColorChip from "./ColorChip";
import type { EntrantBadge } from "@/lib/entrantColors";
import { cn } from "@/lib/utils";

/**
 * Entrant identity marker: color chip + memorable number, optionally with the
 * color name ("● 1 · Blue"). Used on entrant cards, match rows, brackets,
 * standings, and the live scoreboard.
 */
export default function EntrantBadge({
  badge,
  showColorName = false,
  className,
}: {
  badge: EntrantBadge;
  showColorName?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1.5", className)}
      title={`${badge.number} · ${badge.colorName}`}
    >
      <ColorChip color={badge.color} />
      <span className="font-mono text-[0.625rem] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        {badge.number}
        {showColorName ? ` · ${badge.colorName}` : ""}
      </span>
    </span>
  );
}
