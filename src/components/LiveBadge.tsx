import { cn } from "@/lib/utils";

/** Broadcast-style live indicator: glowing red dot with ping + mono label. */
export default function LiveBadge({
  label = "LIVE",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <span className="relative flex size-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-destructive shadow-[0_0_6px_var(--destructive)]" />
      </span>
      <span className="font-mono text-[0.6875rem] font-bold tracking-[0.08em] text-destructive">
        {label}
      </span>
    </span>
  );
}
