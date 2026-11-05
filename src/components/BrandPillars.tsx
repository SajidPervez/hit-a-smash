import { PlayIcon, TrophyIcon, UsersIcon, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const PILLARS: { label: string; icon: LucideIcon; text: string }[] = [
  {
    label: "Play",
    icon: PlayIcon,
    text: "Singles, doubles, and team play for every level",
  },
  {
    label: "Compete",
    icon: TrophyIcon,
    text: "Skill-balanced brackets with live scoreboards",
  },
  {
    label: "Connect",
    icon: UsersIcon,
    text: "Wins, streaks, and club moments worth celebrating",
  },
];

/**
 * The "Play. Compete. Connect." identity trio, shown on the auth heroes.
 * Tile styling matches the stat-tile look used across the dashboards.
 */
export default function BrandPillars({
  className,
  ...props
}: React.ComponentProps<"ul">) {
  return (
    <ul
      {...props}
      className={cn("grid gap-2.5 lg:grid-cols-3", className)}
    >
      {PILLARS.map(({ label, icon: Icon, text }) => (
        <li
          key={label}
          className="rounded-lg bg-elevated p-3.5 ring-1 ring-foreground/5"
        >
          <Icon aria-hidden="true" className="size-4 text-primary" />
          <div className="mt-2 font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-foreground">
            {label}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {text}
          </p>
        </li>
      ))}
    </ul>
  );
}