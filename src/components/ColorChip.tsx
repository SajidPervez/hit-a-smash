import { cn } from "@/lib/utils";

/** Small round color chip used to tag players/teams across the app. */
export default function ColorChip({
  color,
  className,
}: {
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-2.5 shrink-0 rounded-full", className)}
      style={{
        backgroundColor: color,
        boxShadow: "0 0 0 1px color-mix(in oklab, var(--foreground) 14%, transparent)",
      }}
    />
  );
}
