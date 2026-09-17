"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDownIcon, LogOutIcon, UserIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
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
    <nav className="flex items-center gap-1 border-b border-border bg-background px-3 sm:px-6">
      <div className="relative flex min-w-0 flex-1 items-center">
        <div className="flex items-center gap-0.5 overflow-x-auto">
          {tabs.map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={current === tab.key ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: "ghost" }),
                "h-auto shrink-0 rounded-none border-b-2 border-transparent px-3 py-3.5 font-mono text-[0.6875rem] font-semibold tracking-[0.03em] text-muted-foreground hover:bg-transparent hover:text-foreground",
                current === tab.key &&
                  "active border-primary text-primary hover:text-primary",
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
              className="shrink-0 gap-1 rounded-none px-2 py-3.5 font-mono text-[0.6875rem] font-semibold tracking-[0.03em] text-muted-foreground hover:bg-transparent hover:text-foreground"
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
    </nav>
  );
}
