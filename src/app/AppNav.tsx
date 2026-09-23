"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BuildingIcon,
  CheckIcon,
  ChevronDownIcon,
  LogOutIcon,
  UserIcon,
  ZapIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function AppNav({
  activeClubId = null,
  clubs = [],
  hasFreshActivity = false,
}: {
  activeClubId: string | null;
  clubs?: { id: string; name: string }[];
  hasFreshActivity?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [switchingClub, setSwitchingClub] = useState(false);

  const activeClub = clubs.find((c) => c.id === activeClubId) ?? null;

  async function switchClub(clubId: string) {
    if (clubId === activeClubId || switchingClub) return;
    setSwitchingClub(true);
    await fetch("/api/clubs/active", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clubId }),
    });
    setSwitchingClub(false);
    router.refresh();
  }

  const tournamentsHref = activeClubId
    ? `/clubs/${activeClubId}/tournaments`
    : "/clubs";

  const tabs = [
    { key: "home", label: "HOME", href: "/" },
    { key: "tournaments", label: "TOURNAMENTS", href: tournamentsHref },
    {
      key: "activity",
      label: "ACTIVITY",
      href: activeClubId
        ? `/clubs/${activeClubId}/activity`
        : "/clubs",
    },
    { key: "matches", label: "MATCHES", href: "/matches" },
    { key: "clubs", label: "CLUBS", href: "/clubs" },
    { key: "profile", label: "PROFILE", href: "/profile" },
  ];
  let current = "home";
  if (pathname.includes("/activity")) {
    current = "activity";
  } else if (pathname.includes("/leaderboard")) {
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
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 sm:px-6">
        {/* Brand mark on every breakpoint: icon-only on mobile, wordmark from sm up. */}
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-1.5 text-primary"
        >
          <ZapIcon className="size-4" />
          <span className="hidden font-brand text-sm tracking-[0.06em] sm:inline">
            RALLY CLUB
          </span>
        </span>

        {clubs.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Switch club"
                  className="shrink-0 gap-1.5 font-mono text-[0.6875rem] font-semibold tracking-[0.06em]"
                  disabled={switchingClub}
                >
                  <BuildingIcon className="size-3.5 text-muted-foreground" />
                  <span className="max-w-32 truncate">
                    {activeClub?.name ?? "Select club"}
                  </span>
                  <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                </Button>
              }
            >
              <DropdownMenuContent align="start" className="min-w-44">
                <DropdownMenuLabel>Default club</DropdownMenuLabel>
                {clubs.map((club) => (
                  <DropdownMenuItem
                    key={club.id}
                    onClick={() => switchClub(club.id)}
                    className={cn(
                      "gap-2",
                      club.id === activeClubId && "text-primary",
                    )}
                  >
                    {club.id === activeClubId ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      <span className="inline-block size-3.5" aria-hidden="true" />
                    )}
                    <span className="truncate">{club.name}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenuTrigger>
          </DropdownMenu>
        )}

        <div className="relative flex min-w-0 flex-1 items-center">
          <div className="scrollbar-none flex items-center gap-0.5 overflow-x-auto">
            {tabs.map((tab) => (
              <Link
                key={tab.key}
                href={tab.href}
                aria-current={current === tab.key ? "page" : undefined}
                className={cn(
                  "relative shrink-0 rounded-none px-2 py-4 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-muted-foreground transition-colors hover:text-foreground lg:px-3",
                  current === tab.key &&
                    "active text-primary after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:content-[''] hover:text-primary",
                )}
              >
                {tab.label}
                {tab.key === "activity" && hasFreshActivity && (
                  <span
                    aria-label="New activity"
                    className="ml-1 inline-block size-1.5 rounded-full bg-primary align-middle"
                  />
                )}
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
              onClick={handleLogout}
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
