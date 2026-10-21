# Self-enrollment replaces auto-enroll-all-active-members

**Status:** accepted

Tournament creation used to auto-enroll every active member of the club and immediately pair them into Entrants (snake draft by skill) in one atomic step. That pairing isn't always accurate — sometimes an admin needs to correct who's grouped with whom before a tournament starts — and separately, not every active member wants to play in every tournament that gets created.

## Decision

Tournament creation splits into two steps, applying to both SINGLE_ELIMINATION and GROUP_KNOCKOUT structures:

1. **Create** — an admin creates a tournament shell (format, teamSize, and for GROUP_KNOCKOUT the Knockout cutoff). It starts in a new `ENROLLING` status. No Entrants or Matches exist yet.
2. **Enroll** — active members self-enroll or self-unenroll. An admin can additionally create an Admin-enrolled Enrollment (fixing numbers deterministically, e.g. to hit a teamSize-divisible count) or bench/remove any enrolled member — all only while still `ENROLLING`.
3. **Finalize** — the admin triggers this explicitly when ready. The system auto-pairs the enrolled roster into proposed Entrants (balanced pairing, see [ADR 0004](0004-balanced-doubles-pairing.md)); the admin can reshuffle who's paired with whom (but can't add/remove enrolled members at this step); confirming atomically creates the Entrants and generates round 1 or the group-stage schedule, moving the tournament to `ACTIVE`. Rejected if the enrolled count is below the 4-member floor, doesn't divide evenly by teamSize, or is smaller than the Knockout cutoff.

## Considered options

- Keep auto-enroll-all-active-members and only add pair-editing on top — rejected: it doesn't address that not everyone wants to play in every tournament, and conflates "eligible to play" with "playing in this one."
- Auto-finalize once the enrolled count hits a valid target, no separate admin trigger — rejected in favor of an explicit admin finalize action, so the admin has a deliberate window to chase down enrollments or fix numbers before committing, rather than the tournament locking itself the instant a threshold is crossed.
- Admin "invite" as a notification prompting self-enrollment rather than a direct enrollment action — rejected: it wouldn't deterministically fix an enrollment-count problem in time for the admin to finalize, which is the actual use case.
- Bench/remove available after `ACTIVE` (mid-tournament) — rejected for this decision; scoped to `ENROLLING` only. A player dropping out mid-tournament is handled by existing mechanics (Forfeit for group-stage matches, or simply not playing further matches) rather than a new roster-mutation rule for live tournaments.

## Consequences

- `Active member` no longer implies "will be an Entrant" — it now only means "eligible to enroll." Being an Entrant requires an Enrollment plus surviving to finalization.
- `Tournament-ready club`'s 4-active-member floor gates opening a tournament for enrollment, not whether enrollment actually produces enough players — that's re-checked at finalization against the enrolled count, not the club's active-member count.
- `Knockout cutoff` can no longer be validated at tournament creation (entrant count isn't known yet); validation moves to finalization.
