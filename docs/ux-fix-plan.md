# UX Fix Plan — Mobile & Cross-Breakpoint Dashboard/Navigation

Derived from the mobile home-screen critique (all findings verified against
`src/app/page.tsx`, `src/app/AppNav.tsx`, `src/app/LeaderboardPreview.tsx`,
`src/app/layout.tsx`). Every fix below is specified for mobile, tablet (sm/md),
and desktop (lg+) where relevant.

**Per AGENTS.md: before writing code, read the relevant guides in
`node_modules/next/dist/docs/` — this Next version has breaking changes.**

---

## Phase 1 — Quick wins (independent, low risk)

### 1.1 Stat tiles: stop the "SEASON W–L" wrap (`page.tsx:91–113, 137–151`)
- Rename the middle stat label to `W–L` and render with a non-breaking dash
  (`W\u2013L` + `whitespace-nowrap`).
- Lock equal tile heights (`min-h` + `flex flex-col justify-center`) so all
  three baselines align at every viewport width.
- Keep `grid-cols-3 gap-3` on all sizes; only the label needs guarding.

### 1.2 Leaderboard default tab + actionable empty state (`LeaderboardPreview.tsx`)
- Default tab: first format with data, checked in order SINGLES → DOUBLES →
  TEAM (line 40: `useState<Format>("DOUBLES")` → compute initial state from
  `rowsByFormat`). Keeps the server-provided data useful on every screen size.
- Empty state: compact variant (no tall centered block), copy stays, plus a
  CTA link "Record a match →" wired to the existing matches/score-entry flow.
- Touch targets: tab buttons get `min-h-11` (44px) on touch screens
  (`min-h-11 md:min-h-9`-style responsive sizing); keep `sm` visual size on
  desktop.

### 1.3 Match Center row: kill the OPEN/COMPLETED contradiction (`page.tsx:169–223`)
- Make the **whole tournament row a single `<Link>`** (it already wraps a
  container — promote the link, drop the inner "OPEN" text link).
- Replace the hardcoded `OPEN` label with a chevron + a proper **status
  badge**: reuse `LiveBadge` when `status === "ACTIVE"`, otherwise a `Badge`
  showing `ENROLLING` / `COMPLETED` (statuses in `prisma/schema.prisma:95–99`).
- Section header keeps `MATCH CENTER` on the left; move the tournament status
  out of the header entirely (it moves into the row badge). When there is more
  than one tournament, add a count to the header ("MATCH CENTER · 3").
- Result is unambiguous on all screen sizes: row = destination, badge = status.

### 1.4 YOUR CLUBS card dedupe (`page.tsx:225–255`)
- Render the card only when `clubs.length > 1`. With one club, the context is
  already in the hero eyebrow and the (future) nav club switcher — the card is
  pure repetition. Update `page.test.tsx` accordingly (single-club case drops
  the card; multi-club case keeps it).

### 1.5 Name casing normalization (`page.tsx:46,125` + login/signup success paths)
- Add a small `formatDisplayName()` util (`src/lib/`): trims, collapses
  whitespace, title-cases all-lowercase/all-uppercase names ("sp guzara" →
  "Sp Guzara"), leaves mixed-case names untouched. Apply where `user.name`
  renders (home hero at minimum; sweep other render sites opportunistically).

### 1.6 Nav label plurality + mobile brand
- "TOURNAMENT" → "TOURNAMENTS" (`AppNav.tsx:59`); update `AppNav.test.tsx`
  and any copy references.
- Show the brand mark on mobile: unhide the RALLY CLUB wordmark (`AppNav.tsx:98`)
  at compact size (icon only, or icon + shorter wordmark) so the mobile header
  isn't anonymous.

---

## Phase 2 — Navigation restructure (the critical fix)

### 2.1 Mobile bottom tab bar (replaces horizontal tab scroll on <md)
Current state: 6 tabs + account button overflow a ~390px viewport; two
destinations (CLUBS, PROFILE) are unreachable; the 6px scroll-fade affordance
is invisible on the near-black background (`AppNav.tsx:147–174`).

**Chosen direction: bottom navigation bar on mobile** (thumb-reachable,
industry-standard for app-like products; alternatives considered: hamburger
drawer — less discoverable; scroll-with-peek — keeps a hidden-destination
problem).

Spec:
- New mobile layout inside `AppNav` (rendered from `layout.tsx:64–69`):
  - **Top bar (<md):** brand mark + club switcher (when `clubs.length > 1`)
    + account menu. No tabs. Height unchanged (h-14), stays sticky.
  - **Bottom bar (<md):** 4 primary tabs — HOME, MATCHES, ACTIVITY,
    MORE. `fixed bottom-0 inset-x-0 z-40`, `border-t`,
    `env(safe-area-inset-bottom)` padding (requires `viewport-fit=cover` in
    the `Viewport` export in `layout.tsx:34–37`).
    - Icon + 10–11px label per item, active state reuses current
      text-primary + underline/badge language.
    - "MORE" opens a sheet/menu listing TOURNAMENTS, CLUBS, PROFILE, Log out
      (or use the existing account dropdown content — decide during build;
      Tournaments/Clubs/Profile must be reachable).
    - The activity "new activity" dot moves to the bottom-bar ACTIVITY item
      (`AppNav.tsx:161–166` logic preserved).
  - **Bottom padding:** pages need `pb-[calc(theme(spacing.16)+env(safe-area-inset-bottom))]`
    on mobile so content/footer isn't hidden behind the bar (SiteFooter
    included).
- **Top nav (≥md):** tabs return as a normal inline row (6 tabs fit at md+);
  keep the sticky bar, `aria-current`, club switcher, account menu as-is.
- Result: zero horizontal-scrolling navigation at any width; every
  destination reachable by tap on mobile.

### 2.2 Touch-target + spacing pass on remaining nav (`AppNav.tsx`)
- Nav links: `px-3 py-4` (≥44px tall, wider horizontal padding), `gap-1`
  between links.
- Account button and club-switch button: `min-h-11` on mobile.

### 2.3 Desktop layout polish (lg+, optional in this phase)
- Keep the single-column stacked dashboard but give cards a `max-w` cap and
  center (or a 2-column `lg:grid` on home: main column = Match Center +
  Activity; rail = Leaderboard + Clubs) — decide during implementation with a
  1440px screenshot check; do not force it if it adds churn.

---

## Phase 3 — Dashboard hierarchy & content order (`page.tsx`)

### 3.1 Section order (all sizes, mobile benefits most)
Hero + stats → **Match Center** → Activity summary → Leaderboard → Clubs.
Rationale: tournament/match actions are the core loop; leaderboard is
browse/reference. Today tournaments sit ~2.5 screens down on mobile.

### 3.2 Primary action per state
- Featured tournament ACTIVE → row shows LiveBadge; the scoreboard link is
  the primary affordance.
- No tournaments at all → empty state gains an admin-only "Create tournament"
  button (role available from `clubs` list) + muted "All tournaments" link.
- ENROLLING tournament → row badge reads "ENROLLING" so "join/enroll" intent
  is discoverable.

### 3.3 SKILL badge clarity (`page.tsx:128–132`)
- `skillLevel` is an unbounded `Int?` in Prisma — first verify the intended
  scale (seed data / PRD). If bounded 1–10, render "SKILL 4/10" + tooltip;
  otherwise keep "SKILL 4" with `title`/`aria-label` explaining it's the
  club's skill rating.

### 3.4 Micro-typography contrast audit (all screens)
- Measure `text-muted-foreground` against `background`, `card` and
  `elevated` at the sizes actually used (0.625–0.75rem uppercase mono:
  nav, eyebrows, badges, meta lines). Anything below 4.5:1 gets a lighter
  token value or a one-step size bump — check `globals.css` tokens first so
  the fix is systemic, not per-element.
- **Outcome:** base token passes AA everywhere — 6.28:1 on `background`,
  5.90:1 on `card`, 5.62:1 on `elevated`. No token change. However the
  opacity variants failed (`/60` = 2.94:1, `/70` = 3.62:1); the real-text
  usages (footer feedback line, Send-feedback trigger, "optional" label,
  input/textarea placeholders) were bumped to `/85`, which measures
  4.74–4.82:1 on their actual surfaces. The light-theme tokens are unused
  (the app always renders `dark`) and were left as-is.

---

## Files touched (summary)

| File | Change |
|---|---|
| `src/app/AppNav.tsx` | Bottom tab bar (mobile), tab row (≥md), labels, targets, brand |
| `src/app/layout.tsx` | viewport-fit, bottom-bar padding hook, pass-through props |
| `src/app/page.tsx` | Stats labels/alignment, section order, match-center row, clubs card gate, CTAs, name casing |
| `src/app/LeaderboardPreview.tsx` | Default tab, empty-state CTA, tab touch targets |
| `src/app/ActivityHomeSummary.tsx` | Tighten empty-state card (minor) |
| `src/lib/` (new util) | `formatDisplayName()` |
| Tests | `page.test.tsx`, `AppNav.test.tsx`, `LeaderboardPreview.test.tsx` + new cases |

## Verification
- `npx vitest run` (full suite), `npx eslint`, `npx tsc --noEmit`.
- Visual pass at 390×844, 768×1024, 1440×900 on `/`, `/matches`,
  `/clubs/[id]/tournaments` via dev server.
- Confirm no regression on logged-out home (it renders LoginForm from
  `page.tsx:26–35`).

## Suggested commit split
1. Phase 1 quick wins (one commit, all screen sizes).
2. Phase 2 navigation (bottom bar + responsive top nav).
3. Phase 3 hierarchy/contrast polish.