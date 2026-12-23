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
      // "$" anchors a path so "/matches" does not also block a future public
      // page such as "/matches-explained"; "/x/" covers everything below it.
      disallow: [
        "/api/",
        "/oauth/",
        "/mcp$",
        "/mcp/",
        "/clubs/",
        "/matches$",
        "/matches/",
        "/profile$",
        "/profile/",
        "/onboarding/",
        "/reset-password$",
        "/reset-password/",
      ],
    },
    sitemap: `${LIVE_APP_URL}/sitemap.xml`,
  };
}
