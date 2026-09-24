# Handoff: Onboarding Quick Tour — concepts & skill-level audit

Companion to `onboarding_quick_tour_mockups.html` (interactive; open in a
browser). **The mockups are design reference only** — the recommendation below
(Option B + C) has since been **implemented**: `WelcomeTour.tsx` (spotlight,
Option B) and `SetupChecklist.tsx` (checklist card, Option C) on the club
dashboard, persisted via `User.tourCompletedAt` /
`Membership.setupChecklistDismissedAt` (migration
`20261022000000_add_onboarding_tour_flags`).

## Part 1 — Skill-level audit (no change needed)

Verified against code, per the request "skill level set only first time as part
of sign-up onboarding, not on every tournament":

- Skill level is asked **once per club membership**, inside onboarding.
  `submitSkillLevel` (`src/server/onboarding/onboardingService.ts`) only accepts
  a membership whose status is `PENDING`, sets `skillLevel`, and flips it to
  `ACTIVE`. After that the onboarding endpoint can never run again for that
  membership (`ForbiddenError`).
- **No tournament screen or API asks for skill level.** Enrollment, finalization
  and scoring all read the stored value; entrants snapshot the membership's
  skill at finalize, so later edits never rewrite history (matches `CONTEXT.md`).
- The step is triggered whenever a `PENDING` member lands on a club page:
  `JoinClubForm` redirects straight to `/onboarding/[membershipId]`, and the
  club dashboard / tournaments pages redirect `PENDING` members there too
  (this is also how a **club creator** — whose membership starts as a `PENDING`
  admin — gets asked).
- It stays editable afterwards by the member or an admin via the club page's
  "Edit skill level" — by design; changes only affect future tournaments.

**Conclusion: the behavior you asked for is already how it works.** One nuance:
the skill level lives on the `Membership` row (per club), not the `User`
account — so a person who joins three clubs answers once per club, at that
club's onboarding. That is consistent with "set once during onboarding" in
CONTEXT.md; making it a single account-level question at signup would be a
schema change and is *not* recommended (skill is per-club context, admins can
adjust it per club).

## Part 2 — Quick tour: three example patterns

The tour's job, concretely: right after the skill-level screen, tell the
member **what their club needs next** — for a joiner "you're in, here's where
tournaments appear"; for a creator "share this invite code, recruit to 4
active members, then create a tournament".

| | A — Carousel coach cards | B — Spotlight tour | C — Persistent checklist |
|---|---|---|---|
| Where | inside `/onboarding/[membershipId]` after "Finish" | club dashboard, first visit | top of club dashboard |
| Teaches | the loop in the abstract | the *real* screen, with the user's real club/invite code | the remaining setup steps, over days |
| Persists across visits | no | no (dismiss = gone forever) | yes, until done or dismissed |
| Effort | small | medium-large | small-medium + 1 DB/API field |

### Recommendation
**B for the immediate fork, C for the long-running steps.** "Join vs create"
is a one-time decision best made in context (spotlight, role-aware), while
"recruit 3 more players" and "run your first tournament" take days and belong
on a dismissible checklist. If only one can be built, choose **C** for
creators (their bottleneck is recruiting, not navigation) and fold a 1-slide
"how to join" into A for joiners.

## Implementation notes (for whichever option is chosen)

- Gate the tour with a persisted flag (e.g. `User.tourCompletedAt` or
  `Membership.onboardingTourDoneAt`) so it shows exactly once; a
  `localStorage`-only gate breaks across devices.
- Keep copy in one place (a steps array) so wording can be tuned without
  touching layout; branch on `myMembership.role === "ADMIN"` for B.
- Per AGENTS.md: this Next version has breaking changes — read the guides in
  `node_modules/next/dist/docs/` before writing any code.
