"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ActivityIcon,
  BuildingIcon,
  CheckIcon,
  ChevronDownIcon,
  HomeIcon,
  LogOutIcon,
  MenuIcon,
  SwordsIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

import BrandMark from "@/components/BrandMark";
import ThemeToggle from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type NavTab = {
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
};

/** Sections that exist under every club. A deeper route (a specific
 * tournament's bracket, a live match) belongs to the old club, so switching
 * from one of those lands on the new club's section root instead of a deep
 * link that would 404. */
const CLUB_SECTIONS = new Set(["tournaments", "activity", "leaderboard"]);

/**
 * The same screen under the new club, when the current path is club-scoped
 * (`/clubs/{fromClubId}/...`), else null. Collapses deeper paths to the
 * section root — see CLUB_SECTIONS.
 */
export function switchClubPath(
  pathname: string,
  fromClubId: string,
  toClubId: string,
): string | null {
  const prefix = `/clubs/${fromClubId}`;
  if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return null;
  const section = pathname
    .slice(prefix.length)
    .replace(/^\//, "")
    .split("/")[0];
  const suffix = section && CLUB_SECTIONS.has(section) ? `/${section}` : "";
  return `/clubs/${toClubId}${suffix}`;
}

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
    const response = await fetch("/api/clubs/active", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clubId }),
    });
    setSwitchingClub(false);
    if (!response.ok) {
      // The switch didn't persist — re-sync the UI with the server state.
      router.refresh();
      return;
    }
    // On a club-scoped screen (tournaments, activity, …) the page data is
    // keyed by the club in the URL, so a bare refresh would keep showing the
    // old club's content. Follow the user to the same screen of the new club.
    const nextPath = activeClubId
      ? switchClubPath(pathname, activeClubId, clubId)
      : null;
    if (nextPath) {
      router.push(nextPath);
    }
    // Re-render the shared layout so the nav reflects the new active club —
    // push alone reuses the cached layout segment (same combo as logout).
    router.refresh();
  }

  const tournamentsHref = activeClubId
    ? `/clubs/${activeClubId}/tournaments`
    : "/clubs";

  const tabs: NavTab[] = [
    { key: "home", label: "HOME", href: "/", icon: HomeIcon },
    { key: "tournaments", label: "TOURNAMENTS", href: tournamentsHref, icon: TrophyIcon },
    {
      key: "activity",
      label: "ACTIVITY",
      href: activeClubId ? `/clubs/${activeClubId}/activity` : "/clubs",
      icon: ActivityIcon,
    },
    { key: "matches", label: "MATCHES", href: "/matches", icon: SwordsIcon },
    { key: "clubs", label: "CLUBS", href: "/clubs", icon: UsersIcon },
    { key: "profile", label: "PROFILE", href: "/profile", icon: UserIcon },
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
  const moreActive = current === "activity" || current === "profile";

  // Mobile bottom bar: the destinations people reach for constantly (their
  // matches and the tournaments, plus Clubs for members and ratings). Activity
  // and Profile live behind MORE so every destination stays reachable without
  // horizontal scrolling.
  const mobileTabKeys = ["home", "matches", "tournaments", "clubs"] as const;
  const mobileTabs = mobileTabKeys
    .map((key) => tabs.find((tab) => tab.key === key))
    .filter((tab): tab is NavTab => Boolean(tab));
  const moreItems = ["activity", "profile"]
    .map((key) => tabs.find((tab) => tab.key === key))
    .filter((tab): tab is NavTab => Boolean(tab));

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <>
      <nav
        aria-label="Main"
        className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md print:hidden"
      >
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 sm:px-6">
          {/* Brand mark on every breakpoint: icon-only on mobile, wordmark from sm up. */}
          <BrandMark
            aria-hidden="true"
            className="shrink-0"
            iconClassName="size-4"
            wordmarkClassName="hidden text-sm tracking-[0.06em] sm:inline"
          />

          {clubs.length > 1 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label="Switch club"
                    className="min-h-11 shrink-0 gap-1.5 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] md:min-h-8"
                    disabled={switchingClub}
                  >
                    <BuildingIcon className="size-3.5 text-muted-foreground" />
                    <span className="max-w-32 truncate">
                      {activeClub?.name ?? "Select club"}
                    </span>
                    <ChevronDownIcon className="size-3.5 text-muted-foreground" />
                  </Button>
                }
              />
              {/* Content sits as a sibling of the self-closed trigger —
                  nesting it inside the trigger keeps the menu from opening. */}
              <DropdownMenuContent align="start" className="min-w-44">
                {/* DropdownMenuLabel (Menu.GroupLabel) throws unless it sits
                    inside a group — this crash took down the whole app. */}
                <DropdownMenuGroup>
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
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* md+: the full tab row inline. Below md the bottom bar takes over. */}
          <div className="relative hidden min-w-0 flex-1 items-center md:flex">
            <div className="scrollbar-none flex items-center gap-1 overflow-x-auto">
              {tabs.map((tab) => (
                <Link
                  key={tab.key}
                  href={tab.href}
                  aria-current={current === tab.key ? "page" : undefined}
                  className={cn(
                    "relative shrink-0 rounded-none px-3 py-4 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-muted-foreground transition-colors hover:text-foreground",
                    current === tab.key &&
                      "active text-primary after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:content-[''] hover:text-primary",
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

          {/* Mobile: spacer pushes the account menu to the right edge. */}
          <div aria-hidden="true" className="min-w-0 flex-1 md:hidden" />

          <ThemeToggle />

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  aria-label="Account menu"
                  className="min-h-11 shrink-0 gap-1 rounded-md px-2 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-muted-foreground hover:bg-muted hover:text-foreground"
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

      {/* Mobile bottom tab bar — thumb-reachable primary destinations. */}
      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/90 backdrop-blur-md md:hidden print:hidden"
      >
        <div className="mx-auto flex w-full max-w-6xl items-stretch justify-around gap-1 px-2 pb-[env(safe-area-inset-bottom)]">
          {mobileTabs.map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={current === tab.key ? "page" : undefined}
              className={cn(
                "relative flex min-w-14 grow flex-col items-center justify-center gap-0.5 px-1 pb-2 pt-2.5 font-mono text-[0.625rem] font-semibold tracking-[0.06em] text-muted-foreground transition-colors hover:text-foreground",
                current === tab.key &&
                  "text-primary after:absolute after:inset-x-6 after:top-0 after:h-0.5 after:rounded-full after:bg-primary after:content-[''] hover:text-primary",
              )}
            >
              <tab.icon className="size-5" />
              {tab.label}
            </Link>
          ))}

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  aria-label="More navigation"
                  className={cn(
                    "relative flex min-w-14 grow flex-col items-center justify-center gap-0.5 rounded-none px-1 pb-2 pt-2.5 font-mono text-[0.625rem] font-semibold tracking-[0.06em] text-muted-foreground hover:bg-muted hover:text-foreground",
                    moreActive && "text-primary hover:text-primary",
                  )}
                >
                  <MenuIcon className="size-5" />
                  MORE
                  {/* Activity lives in this menu on mobile, so its "new"
                      dot has to show on the button that opens it. */}
                  {hasFreshActivity && (
                    <span
                      aria-label="New activity"
                      className="absolute right-4 top-1.5 size-1.5 rounded-full bg-primary"
                    />
                  )}
                </Button>
              }
            />
            <DropdownMenuContent align="center" side="top" className="min-w-44">
              {moreItems.map((item) => (
                <DropdownMenuItem
                  key={item.key}
                  render={<Link href={item.href} />}
                  className={cn(item.key === current && "text-primary")}
                >
                  {item.label}
                  {item.key === "activity" && hasFreshActivity && (
                    <span
                      aria-label="New activity"
                      className="ml-1 inline-block size-1.5 rounded-full bg-primary align-middle"
                    />
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </nav>
    </>
  );
}