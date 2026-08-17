# Group-knockout as a new orthogonal tournament structure

**Status:** accepted

Hit-a-Smash's `Tournament` was single-elimination only: entrants seeded by skill and round 1 generated atomically at creation. We're adding a second structure — round-robin group stage (self-reported results, no fixed courts/times) feeding BWF-style standings into a knockout bracket — without touching the existing single-elimination path.

## Decision

- New orthogonal field, `TournamentStructure` (`SINGLE_ELIMINATION | GROUP_KNOCKOUT`), independent of `TournamentFormat` (SINGLES/DOUBLES/TEAM). Any entrant composition can run as either structure.
- `Match` gains a `games` relation (up to 3 `Game` rows: game number, scoreA/scoreB, winner), used only when `structure = GROUP_KNOCKOUT`. Single-elimination matches keep `Match.scoreA`/`scoreB` and `MatchPoint(matchId)` exactly as they are today — no `Game` row, no backfill, no change to `leaderboardService.ts` or existing single-elimination read paths. `Game` is purely additive, not a replacement for `Match`'s existing scoring fields.
- The knockout cutoff (a power of 2, e.g. 4/8/16) is chosen by the organizer at tournament creation, not after the group stage finishes — so the bracket shape is fixed from the start and creation is rejected if the group can't support it.
- The knockout bracket generates automatically the instant the last group-stage pairing gets a result — no manual "finalize group stage" step, consistent with the existing "no draft phase" philosophy.
- Correcting a group-stage match after the bracket has already been generated cascades: it re-seeds and regenerates the bracket if no knockout match has been decided yet, and is blocked once any knockout match has a result — the same "blocked once downstream is decided" rule the bracket already applies to itself, extended across the stage boundary.

## Considered options

- Folding group-knockout into `TournamentFormat` as new enum values (e.g. `GROUP_KNOCKOUT_SINGLES`) instead of a second orthogonal field — rejected because format and structure are independent concerns and combining them would multiply the enum.
- Fully separate schema subtree (parallel `GroupMatch`/`KnockoutMatch` + their own game/point tables) instead of extending `Match`/`MatchPoint` — rejected in favor of the shared `Game` child table, since both stages use the identical "best of 3 games" primitive and duplicating it would double the surface area for no isolation benefit.
- Backfilling every existing single-elimination `Match` into the new `Game` shape for uniformity — rejected: it buys one consistent read path at the cost of a real data migration and rewriting `leaderboardService.ts` plus existing UI read paths, for a structure (single-elimination) this ADR isn't changing. `Game` rows exist only for `GROUP_KNOCKOUT` matches; single-elimination keeps reading `Match.scoreA`/`scoreB` directly.
- Manual admin trigger to generate the bracket after group-stage completion — rejected to keep the "atomic, no in-between state" property the rest of the tournament lifecycle already has.

## Consequences

- `CONTEXT.md`'s "Valid match score" was renamed to "Valid game score" and now applies per `Game`, not per `Match`.
- "Bye" (bracket-only, advances the entrant) and "Rest round" (group-stage-only, sits out a round, no advancement) are now distinct terms — do not use them interchangeably.
- "Match result correction" now spans stages: a group-stage correction can unwind and regenerate an already-generated bracket, provided nothing downstream has been decided yet.
