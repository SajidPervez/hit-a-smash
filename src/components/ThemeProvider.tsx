"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Dark stays the default, so nobody's app changes until they flip the toggle.
 * The choice is kept per browser (localStorage) and applied by toggling the
 * `dark` class on <html>, which is what the palette in globals.css keys off.
 * The system setting is deliberately not followed: the toggle is explicit.
 */
export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
