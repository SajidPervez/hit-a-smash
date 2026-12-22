import type { MetadataRoute } from "next";

import { LIVE_APP_URL } from "@/lib/brand";

/**
 * Crawlers may read the public pages. The signed-in app, the API and the
 * OAuth/MCP endpoints have nothing to index. /login and /signup stay
 * crawlable on purpose so their noindex tag can be seen.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/oauth/",
        "/mcp",
        "/clubs/",
        "/matches",
        "/profile",
        "/onboarding/",
        "/reset-password",
      ],
    },
    sitemap: `${LIVE_APP_URL}/sitemap.xml`,
  };
}
