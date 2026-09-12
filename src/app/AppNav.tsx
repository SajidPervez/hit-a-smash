"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDownIcon, LogOutIcon, UserIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function AppNav({ activeClubId }: { activeClubId: string | null }) {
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
    <nav className="flex items-center gap-0.5 overflow-x-auto border-b border-border bg-[#0e0e11] px-3 sm:px-6">
      {tabs.map((tab) => (
        <Button
          key={tab.key}
          asChild
          variant="ghost"
          className={cn(
            "h-auto shrink-0 rounded-none border-b-2 border-transparent px-3 py-3.5 font-mono text-[0.6875rem] font-semibold tracking-[0.03em] text-white/50 hover:bg-transparent hover:text-white/80",
            current === tab.key && "border-primary text-primary hover:text-primary",
          )}
        >
          <Link href={tab.href} aria-current={current === tab.key ? "page" : undefined}>
            {tab.label}
          </Link>
        </Button>
      ))}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            aria-label="Account menu"
            className="ml-auto shrink-0 gap-1 rounded-none px-2 py-3.5 font-mono text-[0.6875rem] font-semibold tracking-[0.03em] text-white/40 hover:bg-transparent hover:text-white/70"
          >
            <UserIcon className="size-3.5" />
            <span className="hidden sm:inline">ACCOUNT</span>
            <ChevronDownIcon className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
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
