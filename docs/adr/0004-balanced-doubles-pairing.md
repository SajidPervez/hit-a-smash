# Balanced pairing replaces the snake draft; odd rosters need an admin choice

**Status:** accepted (stage 1 of 2 — rotating trio is stage 2, not built yet)

Finalization used to pair the enrolled roster with a snake draft on the rounded club skill. That ignores how sure we are of a rating, repeats partners every tournament, can't keep a chosen pair together, and has no answer for an odd number of doubles players.

## Decision

`buildEntrants` (same name and call sites) now balances DOUBLES and TEAM entrants with a cost-minimising search; SINGLES is unchanged.

- **Skill (per player):** admin override if set (full confidence). Otherwise a Bayesian blend `(W_SELF·self + Σ peer + K·clubMean) / (W_SELF + nPeers + K)` with per-rater bias correction (leave-one-out, raters with ≥3 ratings), and a trimmed mean at 5+ peer ratings. `confidence = nPeers/(nPeers+3) × (1 − min(stdev/2, 1))`. The club mean is the mean of every club member's evidence-only estimate. Members who predate self-assessments fall back to their stored level as the self-rating.
- **Cost:** `variance(team strength) + λ_GAP·mean(gap) + λ_REPEAT·Σ past partnerships + λ_UNCERT·low-confidence pairs`, where team strength leans toward the weaker partner (0.6·min + 0.4·max; for teams of 3+, the max term is the mean of the others). Fold start, seeded swap local search, random restarts; deterministic for a given seed.
- **Config:** every constant is in `pairingConfig.ts`. **`LAMBDA_GAP` defaults to 0.1, not the 0.5 first proposed:** the club-mean blend shrinks skill differences, so 0.5 outweighed strength variance and paired 5+5 with 1+1 on the example roster (spread 1.6). At 0.1 the same roster gives spread 0.08.
- **Stored skill:** `Entrant.avgSkill` stays the mean of members' stored (rounded) levels, so what is shown and used for seeding doesn't change. The blended score is used only for balancing and the balance indicator.
- **Partner history** is derived from confirmed Entrants of the club's other non-cancelled tournaments — nothing is written on preview or reshuffle. **Reserve history** is `Tournament.reserveMembershipId`, written at finalization.
- **Odd DOUBLES roster:** the admin must choose before pairing — **Reserve** (the player with the fewest past sit-outs, then lowest confidence, then a seeded pick, sits out; recorded on confirm) or **Wait** (pairing blocked until the count is even). `Tournament.oddPlayerStrategy` is cleared whenever the roster changes, so an odd count warns again. TEAM format keeps the existing "must divide by teamSize" rule.
- **Reshuffle** is stateless: the client echoes `seed`, `refill` and `shownKeys`; the server rebuilds the candidate pool, returns an unseen pairing within `bestCost + max(0.05, 10%·bestBalanceCost)` that shares the fewest pairs with the current one (rebuilding once with a new seed and more restarts if the pool is exhausted), and otherwise says "No other equally balanced pairing available." Admins can lock teams and loosen the tolerance for one reshuffle. Each reshuffle that returns a pairing writes a `PairingReshuffleLog` row; ratings and history are never touched.

## Consequences

- The tolerance's relative part scales with the best pairing's *balance* cost (strength variance + gap), not its total cost. Scaling with the total let a constant low-confidence penalty (nobody has peer ratings yet) make "equally balanced" much looser than intended. The 0.05 absolute floor still applies.
- Existing tests that pinned the exact snake-draft partition for TEAM format now assert properties (partition, avgSkill) instead.
- **Not built yet (stage 2):** the rotating-trio strategy (3-player entrant, per-match lineup rotation, trio in schedule and standings) and the reserve's per-match substitution record. The Reserve option sits a player out for the whole tournament until then.
- Schema additions (`oddPlayerStrategy`, `reserveMembershipId`, `PairingReshuffleLog`) ship as migration `20261023000000_balanced_pairing`, applied to the live database manually.
