import type { MetadataRoute } from "next";

import { LIVE_APP_URL } from "@/lib/brand";

/**
 * Public, indexable pages only. Add a page here when it ships; account and
 * signed-in routes must never appear.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${LIVE_APP_URL}/` },
    { url: `${LIVE_APP_URL}/badminton-bracket-generator` },
    { url: `${LIVE_APP_URL}/round-robin-knockout` },
    { url: `${LIVE_APP_URL}/how-to-run-a-badminton-tournament` },
  ];
}
