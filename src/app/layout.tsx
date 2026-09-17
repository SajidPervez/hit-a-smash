import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";

import "./globals.css";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getEffectiveActiveClub } from "@/server/membership/membershipService";
import AppNav from "./AppNav";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});
export const metadata: Metadata = {
  title: "Hit-a-Smash",
  description: "Badminton club tournaments with skill-balanced pairing",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUserFromCookies();
  const activeClub = user
    ? await getEffectiveActiveClub(user.id, user.activeClubId)
    : null;

  return (
    <html
      lang="en"
      className={cn("dark", "antialiased", geistMono.variable, "font-sans", geist.variable)}
    >
      <body>
        {user && <AppNav activeClubId={activeClub?.id ?? null} />}
        {children}
      </body>
    </html>
  );
}
