import { describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

/** Does a robots.txt path rule block this URL path? Supports "$" and prefix rules. */
function blocks(rule: string, path: string): boolean {
  return rule.endsWith("$") ? path === rule.slice(0, -1) : path.startsWith(rule);
}

describe("robots.txt", () => {
  const disallow = (() => {
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    return ([] as string[]).concat(rule.disallow ?? []);
  })();
  const isBlocked = (path: string) => disallow.some((r) => blocks(r, path));

  it("links the sitemap", () => {
    expect(robots().sitemap).toBe("https://hitasmash.com/sitemap.xml");
  });

  it("keeps the signed-in app and API out of search", () => {
    for (const path of [
      "/api/clubs",
      "/oauth/authorize",
      "/mcp",
      "/clubs/abc",
      "/matches",
      "/matches/abc",
      "/profile",
      "/onboarding/abc",
      "/reset-password",
    ]) {
      expect(isBlocked(path), path).toBe(true);
    }
  });

  it("does not block public pages, including ones that start like a private one", () => {
    for (const path of [
      "/",
      "/login",
      "/signup",
      "/badminton-bracket-generator",
      "/round-robin-knockout",
      "/how-to-run-a-badminton-tournament",
      "/matches-explained",
      "/profile-tips",
    ]) {
      expect(isBlocked(path), path).toBe(false);
    }
  });
});

describe("sitemap.xml", () => {
  it("lists only public pages", () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls).toContain("https://hitasmash.com/");
    for (const u of urls) {
      expect(u).not.toMatch(/\/(login|signup|forgot-password|reset-password|clubs|api)/);
    }
  });
});
