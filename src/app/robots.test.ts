import { describe, expect, it } from "vitest";
import robots from "./robots";
import sitemap from "./sitemap";

describe("robots.txt", () => {
  it("links the sitemap and keeps the signed-in app and API out of search", () => {
    const r = robots();
    expect(r.sitemap).toBe("https://hitasmash.com/sitemap.xml");
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    expect(rule.disallow).toEqual(
      expect.arrayContaining(["/api/", "/clubs/", "/oauth/", "/mcp"]),
    );
    // The noindex tags on /login and /signup are only seen if crawlers can fetch them.
    expect(rule.disallow).not.toContain("/login");
    expect(rule.disallow).not.toContain("/signup");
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
