import type { Metadata, Viewport } from "next";
import {
  Bungee,
  Cookie,
  Inter,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";

import "./globals.css";
import { APP_NAME, APP_TAGLINE, LIVE_APP_URL } from "@/lib/brand";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { getClubActivitySummary } from "@/server/activity/activityService";
import AppNav from "./AppNav";
import NavErrorBoundary from "@/components/NavErrorBoundary";
import SiteFooter from "@/components/SiteFooter";
import ThemeProvider from "@/components/ThemeProvider";
import { cn } from "@/lib/utils";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-display",
});

const bungee = Bungee({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-wordmark",
});

// Script face for the landing page's "Buy me a coffee" button. Not preloaded:
// only the landing page uses it, so other pages never download it.
const cookie = Cookie({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-cookie",
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});
const description = `${APP_TAGLINE} Open-source badminton tournaments for clubs: skill-balanced pairing, court planning, live scoring, and an MCP server for Claude and ChatGPT.`;

export const metadata: Metadata = {
  // Resolves the relative Open Graph image below to an absolute URL.
  metadataBase: new URL(LIVE_APP_URL),
  title: APP_NAME,
  description,
  // Link previews when the landing page is shared.
  openGraph: {
    title: APP_NAME,
    description,
    type: "website",
    images: [{ url: "/landing/dashboard.jpg", width: 1305, height: 924 }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Required for env(safe-area-inset-bottom) on iOS, used by the mobile
  // bottom navigation bar.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUserFromCookies();
  const clubs = user ? await listClubsForUser(user.id) : [];
  const activeClub = user
    ? (clubs.find((c) => c.id === user.activeClubId) ?? clubs[0] ?? null)
    : null;
  const activitySummary = activeClub
    ? await getClubActivitySummary(activeClub.id, activeClub.membershipId)
    : null;

  return (
    <html
      lang="en"
      // next-themes sets the `dark` class before first paint, so the server's
      // markup and the client's can differ on this one element.
      suppressHydrationWarning
      className={cn(
        "antialiased",
        jetbrainsMono.variable,
        spaceGrotesk.variable,
        bungee.variable,
        cookie.variable,
        "font-sans",
        inter.variable,
      )}
    >
      <body className="flex min-h-svh flex-col">
        <ThemeProvider>
        {user && (
          /* error.tsx does not cover the root layout, so the nav gets its own
             boundary — a crash inside AppNav must not blank the whole page. */
          <NavErrorBoundary>
            <AppNav
              activeClubId={activeClub?.id ?? null}
              clubs={clubs.map((c) => ({ id: c.id, name: c.name }))}
              hasFreshActivity={activitySummary?.hasFreshActivity ?? false}
            />
          </NavErrorBoundary>
        )}
        <div className="flex flex-1 flex-col">{children}</div>
        {/* The public bracket generator link is for visitors; signed-in people are
            already in the app. */}
        <SiteFooter userEmail={user?.email ?? null} showBracketLink={!user} />
        {/* Reserve space for the fixed mobile bottom nav so the footer is
            never hidden behind it (bar is hidden at md+). */}
        {user && (
          <div
            aria-hidden="true"
            className="h-[calc(3.5rem+env(safe-area-inset-bottom))] md:hidden"
          />
        )}
        </ThemeProvider>
      </body>
    </html>
  );
}
