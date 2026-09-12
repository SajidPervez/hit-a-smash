"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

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
    <nav className="app-nav">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={`app-nav-tab${current === tab.key ? " active" : ""}`}
        >
          {tab.label}
        </Link>
      ))}
      <button
        type="button"
        className="app-nav-logout"
        onClick={handleLogout}
        disabled={loggingOut}
        aria-busy={loggingOut}
      >
        {loggingOut ? "LOGGING OUT…" : "LOG OUT"}
      </button>
    </nav>
  );
}
