"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDownIcon, LogOutIcon, UserIcon, ZapIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function AppNav({
  activeClubId,
}: {
  activeClubId: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const tournamentsHref = activeClubId
    ? `/clubs/${activeClubId}/tournaments`
    : "/clubs";

  const tabs = [
    { key: "home", label: "HOME", href: "/" },
    { key: "tournaments", label: "TOURNAMENT", href: tournamentsHref },
    { key: "matches", label: "MATCHES", href: "/matches" },
    { key: "clubs", label: "CLUBS", href: "/clubs" },
    { key: "profile", label: "PROFILE", href: "/profile" },
  ];
  let current = "home";
  if (pathname.includes("/leaderboard")) {
    current = "home";
  } else if (pathname === "/matches" || pathname.includes("/matches/")) {
    current = "matches";
  } else if (pathname.includes("/tournaments")) {
    current = "tournaments";
  } else if (pathname === "/profile") {
    current = "profile";
  } else if (pathname.startsWith("/clubs")) {
    current = "clubs";
  }

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <nav className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-4 px-4 sm:px-6">
        <span
          aria-hidden="true"
          className="hidden shrink-0 items-center gap-1.5 font-mono text-xs font-bold tracking-[0.14em] text-primary sm:inline-flex"
        >
          <ZapIcon className="size-3.5" />
          HIT-A-SMASH
        </span>

        <div className="relative flex min-w-0 flex-1 items-center">
          <div className="flex items-center gap-0.5 overflow-x-auto">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={current === tab.key ? "page" : undefined}
                className={cn(
                  "relative shrink-0 rounded-none px-3 py-4 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-muted-foreground transition-colors hover:text-foreground",
                  current === tab.key &&
                    "active text-primary after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:content-[''] hover:text-primary",
                )}
              >
                {tab.label}
              </Link>
            ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-background to-transparent"
          />
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                aria-label="Account menu"
                className="shrink-0 gap-1 rounded-md px-2 py-2 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <UserIcon className="size-3.5" />
                <span className="hidden sm:inline">ACCOUNT</span>
                <ChevronDownIcon className="size-3.5" />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              variant="destructive"
              disabled={loggingOut}
              onSelect={(e) => {
                e.preventDefault();
                handleLogout();
              }}
            >
              <LogOutIcon />
              {loggingOut ? "Logging out…" : "Log out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
