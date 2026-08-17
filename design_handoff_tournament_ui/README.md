# Handoff: Hit-a-Smash UI Refresh (Terminal/Console Direction)

## Overview
Visual refresh of the Hit-a-Smash badminton club/tournament app, applying a dark "terminal/console" aesthetic (inspired by gortex.dev) to the existing screens, plus two new speculative features: **live scoring** and an **all-time club leaderboard**.

## About the Design Files
The bundled file (`Badminton Tournament UI.dc.html`) is a **design reference built in HTML/CSS** — static mockups showing the intended look, layout, and copy. It is not production code. The task is to **recreate these designs inside the existing Next.js app** (`src/app`, React Server Components + existing `globals.css` conventions), using the app's real data instead of the mock data shown here.

## Fidelity
**High-fidelity.** Colors, type, spacing, and copy below should be followed closely. Where a screen introduces new data (live scoring, leaderboard), treat the layout/style as final but the specific numbers as illustrative.

## Design tokens

Replace the current `globals.css` dark-mode tokens with:

- Background: `#0a0a0c` (page), `#111114` (card / panel)
- Border: `rgba(255,255,255,.08)` default, `rgba(255,255,255,.1)`–`.15` on cards/inputs
- Accent (primary/links/buttons): `#6d8cff`
- Accent on dark fill: text `#0a0a0c` on `#6d8cff` background
- Success/active: `#7fdc9a` (badge text+border)
- Live/danger: `#ff5c5c` dot, `#ff8080` text
- Muted text: `rgba(255,255,255,.35)` (labels) → `rgba(255,255,255,.7)` (body)
- Fonts: headings `'Space Grotesk'` 600/700; labels, badges, scores, invite codes, log lines `'JetBrains Mono'` 400–700; body copy `'Inter'`. Load via Google Fonts.
- Radius: 8px inputs/buttons, 10–12px cards
- Section labels: small mono caps with a `§0N ·` prefix (e.g. `§01 · MEMBERS (6)`), color `rgba(255,255,255,.35)`, letter-spacing `.06em`
- Badges/pills: mono, 9–10px, border-radius 20px, 1px border in the relevant status color, 3px/7-8px padding
- Live indicator: 6px dot, `#ff5c5c` bg + `0 0 6px #ff5c5c` glow, next to mono red label

## Screens

### 1. Login (`/login`)
- Card, 460px reference width (scales to page-shell 640px max-width container)
- "HIT-A-SMASH" mono micro-label top, `Log in` H1 in Space Grotesk 24px/700
- Email + password fields: mono 10px uppercase label above each input; input is a 1px bordered, `#111114`-filled 8px-radius box
- Primary button: solid `#6d8cff` fill, `#0a0a0c` text, full width, 700 weight
- Footer link "Sign up" in accent color

### 2. Home (`/`)
- Header: mono micro-label + "Welcome, {name}" H1 (Space Grotesk 24px), "Log out" outlined button top-right
- Action row: "Create a club" (solid accent) + "Join a club" (outlined accent) side by side, equal width
- "§01 · YOUR CLUBS" section: each club row = name (Inter 15px/600) left, role+status pill right (`ADMIN · ACTIVE` / `MEMBER · ACTIVE`), rows separated by 1px hairline

### 3. Club dashboard (`/clubs/[clubId]`)
- Header card: club name H1 (22px), "Log out" button top-right, invite code line (mono, code in `#fff` bold, "Regenerate" mini outlined button) — admin only, "← All your clubs" link
- Members card: "§01 · MEMBERS (N)" label, each row = name + role/status/skill pill; admin sees inline "Promote"/"Remove" mono-pill buttons next to non-admin rows
- Tournaments card: "§02 · TOURNAMENTS" label + "Create tournament" solid button inline right; each tournament row = format (mono caps, e.g. `DOUBLES`) + status pill (`ACTIVE` green outline / `COMPLETED` neutral outline)

### 4. Create tournament (`/clubs/[clubId]/tournaments/new`)
- "← Back to club" link, "Create tournament" H1
- Format picker: 3 equal segments (SINGLES / DOUBLES / TEAM), selected = accent border + accent text, unselected = neutral border + muted text
- Helper copy below (12px muted) explaining seeding happens immediately, no draft phase
- Solid accent submit button, full width

### 5. Tournament / bracket (`/clubs/[clubId]/tournaments/[tournamentId]`)
- Header: back link, format H1 + status pill inline
- "§01 · ENTRANTS": 2-column list, entrant name left, `avg skill N.N` mono muted right
- "§02 · ROUND N" (repeat per round): each match in its own 1px-bordered 8px-radius box; decided match shows both scores inline + a small `WINNER: NAME` mono pill; a bye shows "vs Bye" in low-contrast text
- Undecided/eligible match gets an outlined-in-accent score entry box: "Score A" / "Score B" mono inputs + solid "Save" button inline
- Completed tournament: show a 🏆 champion line under the header

### 6. Join a club (`/clubs/join`)
- "← All your clubs" link, "Join a club" H1
- Single "Invite code" mono input (uppercase, letter-spaced), solid accent "Join club" button

### 7. Live scoring — speculative, NEW screen
- Purpose: point-by-point live tracking during an in-progress match (does not exist in current schema/UI)
- Header: back link + live indicator (dot + "LIVE" mono red)
- "§01 · {FORMAT} · ROUND N · GAME N": 3-column score table (entrant name / previous game score, muted / current game score, large accent-highlighted mono numeral)
- "§02 · LIVE POINT LOG": reverse-chronological mono log lines, e.g. "18-15 → Carter smash winner"
- Two full-width point-award buttons at the bottom: solid accent "+1 {entrant A}" / outlined "+1 {entrant B}"
- **Backend implication**: needs a new `Point`/`GameEvent` model (or a live game-state field on `Match`) to persist point-by-point state and log entries; current `Match` only stores final `scoreA`/`scoreB`.

### 8. Club leaderboard — speculative, NEW screen
- Purpose: all-time member standings within a club, aggregated across tournament history (does not exist currently)
- Header: back link, "Leaderboard" H1, "§01 · ALL-TIME · {CLUB NAME}" mono sublabel
- Ranked table: `#`, `MEMBER`, `W`, `L`, `WIN%` columns, mono 13px; rank 1 row tinted accent color, rows fade in contrast going down
- **Backend implication**: needs a query aggregating `Match.winnerId`/entrant membership across all of a club's completed tournaments per `Membership`, computed on read (no new persisted model required beyond existing `Match`/`Entrant`/`EntrantMember`).

## Interactions & behavior
- All buttons/links use existing route/action wiring already in the codebase (Server Actions / form posts) — only the visual layer changes; keep the same click targets and forms (`PromoteButton`, `RemoveMemberButton`, `ScoreEntryForm`, `RegenerateInviteCodeButton`, `DeleteClubButton`, `LeaveClubButton`, `ClubSwitcher`, `EditSkillLevelForm`, `LogoutButton`, `JoinClubForm`, `CancelTournamentButton`) — restyle in place, don't rewrite their logic.
- Score entry / correction: keep existing `ScoreEntryForm` validation (valid badminton score rules per `CONTEXT.md`); only restyle inputs/buttons per tokens above.
- Live scoring and leaderboard are additive — implement as new routes/components; they don't replace anything existing.

## Files
- `Badminton Tournament UI.dc.html` — full HTML design reference for all 8 screens above (open in a browser)

## Codebase context (for implementer)
Existing stack: Next.js App Router, Prisma/Postgres, `src/app/**` pages, styles currently in `src/app/globals.css` using CSS custom properties (`--background`, `--foreground`, `--border`, `--muted`, `--accent`, `--danger`, `--card-bg`) and utility classes (`.page-shell`, `.card`, `.member-list`, `.member-row`, `.badge`, `.button`). Recreate the new look by updating these existing tokens/classes rather than introducing a parallel styling system.
