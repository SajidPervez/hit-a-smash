import { describe, expect, it } from "vitest";
import { callRoute, type RouteHandler } from "./dispatch";

const user = { id: "u1", email: "a@example.com", name: "A", activeClubId: null };

describe("callRoute", () => {
  it("hands the route the real public origin, not a placeholder host", async () => {
    let seen: Request | undefined;
    const handler: RouteHandler = (request) => {
      seen = request;
      return Response.json({ ok: true });
    };
    await callRoute(
      user,
      { method: "PUT", path: "/api/tournaments/{tournamentId}/start-date", handler },
      { tournamentId: "t 1/../x", startsAt: "2026-12-01" },
      "https://www.hitasmash.com",
    );
    // Routes such as start-date build email links from request.url's origin.
    expect(new URL(seen!.url).origin).toBe("https://www.hitasmash.com");
    // Path ids are encoded, never allowed to change the route.
    expect(new URL(seen!.url).pathname).toBe(
      "/api/tournaments/t%201%2F..%2Fx/start-date",
    );
    expect(await seen!.json()).toEqual({ startsAt: "2026-12-01" });
  });

  it("turns a route's JSON error into a tool error and hides crashes", async () => {
    const denied = await callRoute(
      user,
      {
        method: "POST",
        path: "/api/x",
        handler: () => Response.json({ error: "Nope" }, { status: 403 }),
      },
      {},
      "http://localhost",
    );
    expect(denied).toMatchObject({ isError: true });
    expect(denied.content[0].text).toBe("403: Nope");

    const crashed = await callRoute(
      user,
      {
        method: "POST",
        path: "/api/x",
        handler: () => {
          throw new Error("db password is hunter2");
        },
      },
      {},
      "http://localhost",
    );
    expect(crashed.isError).toBe(true);
    expect(crashed.content[0].text).not.toContain("hunter2");
  });
});
