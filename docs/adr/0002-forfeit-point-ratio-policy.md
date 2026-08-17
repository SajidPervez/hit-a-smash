# Forfeit/retirement point-ratio policy

**Status:** accepted

Group-stage standings use point ratio (points won ÷ points lost) as a tiebreaker after match wins and head-to-head. Forfeits — a no-show by deadline, or a mid-match retirement — need a defined effect on that ratio, since a naive default (e.g. a fabricated 21-0 score) would distort it either for or against the forfeiting entrant.

## Decision

A forfeited match records a loss for the forfeiting entrant with no fabricated score. For a no-show, nothing is recorded at all. For a mid-match retirement, any `Game`s that already reached a valid final score before the retirement still count toward point ratio; only the abandoned, in-progress `Game` is discarded — it counts toward neither entrant's point ratio.

## Considered options

- Loss with a fixed differential (e.g. 21-0 per game needed to reach a decision), included in point ratio — rejected: a fabricated blowout score would distort the ratio for both entrants, effectively fabricating a magnitude that never happened.
- Loss with a fixed differential, excluded from point ratio — rejected for the same reason once the fixed score serves no purpose if it isn't counted; simpler to never record it.
- Discarding the entire match on retirement, including already-completed games — rejected as the default: a game an entrant legitimately won before the opponent retired reflects a real result and should count, even though the match as a whole didn't finish.
