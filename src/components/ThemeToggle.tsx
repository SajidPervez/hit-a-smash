"use client";

import { useSyncExternalStore } from "react";
import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const noopSubscribe = () => () => {};

/**
 * Light/dark switch. The saved theme is only known in the browser, so the
 * label waits until after hydration; before that it stays neutral and the
 * icon follows the `dark` class through CSS alone, so there is no flash.
 */
export default function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

  const isDark = mounted ? resolvedTheme === "dark" : undefined;
  const label =
    isDark === undefined
      ? "Switch color theme"
      : isDark
        ? "Switch to light theme"
        : "Switch to dark theme";

  return (
    <Button
      type="button"
      variant="ghost"
      aria-label={label}
      title={label}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn(
        "min-h-11 min-w-11 shrink-0 rounded-md px-2 text-muted-foreground hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      {/* Sun while dark (tap for light), moon while light (tap for dark). */}
      <SunIcon aria-hidden="true" className="hidden size-4 dark:block" />
      <MoonIcon aria-hidden="true" className="size-4 dark:hidden" />
    </Button>
  );
}
