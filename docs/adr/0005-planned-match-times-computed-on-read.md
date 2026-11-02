# Planned match times are computed on read from the sessions, not stored

**Status:** accepted (phase 1: read-only planning; suggested courts are advisory)

Courts are only available for limited hours, so admins need to say when play happens and see how many sessions the tournament will take. Players need an idea of when their match is.

## Decision

An admin sets, per tournament, the **sessions** (date + start + end, wall-clock), the **average minutes per match** and the **timezone** those times are in. From those, the current matches and the current time, `planSchedule` (pure, `matchPlanner.ts`) lays the remaining matches onto slots across the club's courts. `getTournamentPlan` feeds it and the tournament page shows the result. **Nothing is stored per match.**

Why not store a time per match:

- Planned times are estimates that must **re-flow** as matches finish early or late. Stored times would be stale after every score and would need rewriting on every result, correction and forfeit.
- Single-elimination later rounds are deleted and regenerated when a score is corrected. Times stored on them would be lost anyway.
- The tournament page already re-fetches every 30 seconds (`AutoRefresh`), so recomputing on read gives re-flow for free.
- No change to `Match`, so no data migration and no risk to existing rows.

Persisted: `Tournament.matchMinutes`, `Tournament.timeZone` and `TournamentSession` rows only.

## How the plan is built

- **Slots.** Each session is cut into whole slots of `matchMinutes`. The session under way starts from now, not from its opening. Sessions already over are ignored. If the configured sessions run out, the plan continues on **projected sessions** that repeat the last one on the following days (keeping the same wall-clock hours across DST), and reports how many extra sessions are needed.
- **Order.** Priority is phase, then round, then creation order. The group stage is one phase; each knockout round, and each round of a plain bracket, is its own phase. A later phase starts only after every earlier phase has ended, because later rounds are drawn only once the previous round is decided.
- **Players.** Hard rule: nobody is in two matches in one slot. Soft rule: a rest slot between a player's matches within a session. The soft rule is relaxed rather than leave a court idle, and the match is flagged (shown to admins only).
- **Which days projected sessions fall on.** `Tournament.repeatWeekdays` (comma-separated 0-6, 0 = Sunday; null = every day) says which weekdays extra sessions use. The nth projected session is the nth date after the last real session that falls on one of those weekdays, with the last session's wall-clock hours. A club that only plays Wednesdays picks Wednesday; another can pick Wed and Sat. Plans saved before the column existed have null and keep projecting every day. In the form, nothing picked means "the weekday of the last session"; once the admin ticks a day, their choice stands. Only the estimate beyond the configured sessions depends on this; explicit sessions are always used as entered.
- **Per-session numbers.** The planner also reports, for every session still ahead, its room (whole slots per court, from now if it is under way) and how many matches it places there. Configured sessions are always listed, even if the plan never opened them; a projected session only if it is used. The time plan card multiplies the room by the number of courts and lists the sessions, so an admin can see how full each day is.
- **Courts.** A match an admin already put on a court keeps that court and waits its turn there. Any other match gets a **suggested** court, advisory only; nothing is written to `Match.courtId`.
- **Not-yet-drawn matches** are anonymous placeholders projected from the bracket's shape (winners pair off, an odd one out gets a bye), so the session count covers the whole tournament. They get no time shown until they exist.
- **Underway matches** (games or live points recorded) take the first slot on their own court, so a match running long pushes everything after it.

## Courts run on time, not on scores

Nobody marks a match as started or finished: a player enters the score afterwards, if and when they get round to it. So the court does not wait for scores (`courtTimeline.ts`):

- Matches on a court are given its time one after another from the start of the session, each for its tournament's minutes per match, and not before the match was put on the court (`Match.courtAssignedAt`).
- An unscored match ends at the end of its allotted time. When that has passed it is **overdue**: assumed finished or running over, the next match is on court now, and the match shows "Overdue, enter the score" to its players and admins.
- A scored match ends when its score was entered if that was early (the next match is pulled forward), and at the end of its allotted time otherwise (a late entry pushes nothing back).
- Overdue matches are left out of the plan; a match whose time is running is treated as in progress.
- The scoring lock (a held match) still waits for the player's other match to be scored, even when that match is overdue, so results go in in order. Only the court queue is not held up.

Only matches whose tournament has minutes per match and a session under way right now are timed; others behave as before. The timeline is derived on read from the session, `courtAssignedAt` and the scores recorded, so nothing else is stored.

## Known limits

- Courts advance in lockstep slots; per-court drift is ignored.
- The plan assumes the tournament may use every court the club has. Other tournaments' queues are not considered.
- Placeholders are anonymous, so there is no rest guarantee into a round that isn't drawn yet.
- Times are estimates and are always labelled as such.

## Not done yet

An admin "apply suggested courts" action, planned times on the Matches page, a stage-aware sort for the court queue (knockout round 1 currently sorts beside group round 1), and times in notification emails.
