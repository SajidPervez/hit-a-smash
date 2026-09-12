import type { Metadata, Viewport } from "next";
import { Space_Grotesk, JetBrains_Mono, Inter } from "next/font/google";
import "./globals.css";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { getEffectiveActiveClub } from "@/server/membership/membershipService";
import AppNav from "./AppNav";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Hit-a-Smash",
  description: "Badminton club tournaments with skill-balanced pairing",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0a0a0c",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUserFromCookies();
  const activeClub = user
    ? await getEffectiveActiveClub(user.id, user.activeClubId)
    : null;

  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable} ${inter.variable}`}
    >
      <body>
        {user && <AppNav activeClubId={activeClub?.id ?? null} />}
        {children}
      </body>
    </html>
  );
}
