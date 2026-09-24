/**
 * End-to-end smoke test for the onboarding tour + setup checklist against the
 * RUNNING dev server (http://localhost:3000). Exercises the real HTTP flow:
 *
 *   signup → create club → skill-level onboarding → dashboard HTML contains
 *   tour anchors + checklist → tour-complete API persists the flag (verified
 *   in dev.db) → checklist-dismiss API hides the card → rows cleaned up.
 *
 * Run with: node scripts/e2e-onboarding-tour.mjs
 */
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

const BASE = "http://localhost:3000";
const email = `smoke-${Date.now()}@example.com`;
let sessionToken = null;
let passed = 0;
let failed = 0;

function check(name, condition, detail = "") {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function req(path, { method = "GET", body } = {}) {
  const headers = { "content-type": "application/json" };
  if (sessionToken) headers.cookie = `session=${sessionToken}`;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const pair = c.split(";")[0];
    if (pair.startsWith("session=")) sessionToken = pair.slice("session=".length);
  }
  return res;
}

const db = new Database("dev.db");

try {
  console.log("Smoke test against", BASE);

  // 1. Sign up (sets the session cookie).
  const signup = await req("/api/auth/signup", {
    method: "POST",
    body: { name: "Smoke Tester", email, password: "smokepass123" },
  });
  check("signup returns 201", signup.status === 201, `got ${signup.status}`);
  check("session cookie captured", Boolean(sessionToken));

  // 2. Create a club (creator becomes a PENDING admin).
  const clubRes = await req("/api/clubs", {
    method: "POST",
    body: { name: "Smoke Tour Club" },
  });
  check("club created (201)", clubRes.status === 201, `got ${clubRes.status}`);
  const { club, membership } = await clubRes.json();

  // 3. Skill-level onboarding — the only place skill is ever asked.
  const onboard = await req("/api/onboarding", {
    method: "POST",
    body: { membershipId: membership.id, skillLevel: 3 },
  });
  check("onboarding accepted (200)", onboard.status === 200, `got ${onboard.status}`);
  const onboarded = await onboard.json();
  check("membership now ACTIVE with skill", onboarded.membership?.status === "ACTIVE" && onboarded.membership?.skillLevel === 3);
  check("onboarding API refuses a second time (403)", (await req("/api/onboarding", { method: "POST", body: { membershipId: membership.id, skillLevel: 4 } })).status === 403);

  // 4. Dashboard HTML: tour anchors + admin checklist visible.
  const page1 = await (await req(`/clubs/${club.id}`)).text();
  check('dashboard renders tour anchor "invite-code"', page1.includes('data-tour-anchor="invite-code"'));
  check('dashboard renders tour anchor "members"', page1.includes('data-tour-anchor="members"'));
  check('dashboard renders tour anchor "tournaments"', page1.includes('data-tour-anchor="tournaments"'));
  check("checklist card visible for admin", page1.includes("GET STARTED"));
  check("checklist shows member floor progress", page1.includes("1 of 4 active"));

  // 5. Complete the tour — flag persisted once per person.
  const tour = await req("/api/user/tour-complete", { method: "POST", body: {} });
  check("tour-complete returns 200", tour.status === 200, `got ${tour.status}`);
  const userId = db.prepare("SELECT id FROM User WHERE email = ?").get(email).id;
  check(
    "User.tourCompletedAt persisted",
    db.prepare("SELECT tourCompletedAt FROM User WHERE id = ?").get(userId).tourCompletedAt !== null,
  );

  // 6. Dismiss the checklist — persisted per membership, card gone from HTML.
  const dismiss = await req(`/api/memberships/${membership.id}/checklist-dismiss`, { method: "POST", body: {} });
  check("checklist-dismiss returns 200", dismiss.status === 200, `got ${dismiss.status}`);
  const page2 = await (await req(`/clubs/${club.id}`)).text();
  check("checklist card gone after dismissal", !page2.includes("GET STARTED"));

  // 7. Idempotency + authorization sanity on the flag APIs.
  check("tour-complete idempotent (200 again)", (await req("/api/user/tour-complete", { method: "POST", body: {} })).status === 200);

  console.log(`\nResult: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} catch (err) {
  console.error("Smoke test crashed:", err);
  process.exitCode = 1;
} finally {
  // Cleanup the smoke-test rows (session → membership → club → user).
  try {
    const user = db.prepare("SELECT id FROM User WHERE email = ?").get(email);
    if (user) {
      db.prepare("DELETE FROM Session WHERE userId = ?").run(user.id);
      const memberships = db
        .prepare("SELECT id, clubId FROM Membership WHERE userId = ?")
        .all(user.id);
      for (const m of memberships) {
        db.prepare("DELETE FROM Membership WHERE id = ?").run(m.id);
        db.prepare("DELETE FROM Club WHERE id = ?").run(m.clubId);
      }
      db.prepare("DELETE FROM User WHERE id = ?").run(user.id);
      console.log("Cleanup: smoke-test rows removed from dev.db");
    }
  } catch (cleanupErr) {
    console.error("Cleanup failed:", cleanupErr);
  }
  db.close();
}
