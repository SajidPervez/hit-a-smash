# Balanced pairing replaces the snake draft; odd rosters need an admin choice

**Status:** accepted (stage 1: balanced pairing, Reserve, Wait, Reshuffle; stage 2: rotating trio and reserve substitution)

Finalization used to pair the enrolled roster with a snake draft on the rounded club skill. That ignores how sure we are of a rating, repeats partners every tournament, can't keep a chosen pair together, and has no answer for an odd number of doubles players.

## Decision

`buildEntrants` (same name and call sites) now balances DOUBLES and TEAM entrants with a cost-minimising search; SINGLES is unchanged.

- **Skill (per player):** admin override if set (full confidence). Otherwise a Bayesian blend `(W_SELF·self + Σ peer + K·clubMean) / (W_SELF + nPeers + K)` with per-rater bias correction (leave-one-out, raters with ≥3 ratings), and a trimmed mean at 5+ peer ratings. `confidence = nPeers/(nPeers+3) × (1 − min(stdev/2, 1))`. The club mean is the mean of every club member's evidence-only estimate. Members who predate self-assessments fall back to their stored level as the self-rating.
- **Cost:** `variance(team strength) + λ_GAP·mean(gap) + λ_REPEAT·Σ past partnerships + λ_UNCERT·low-confidence pairs`, where team strength leans toward the weaker partner (0.6·min + 0.4·max; for teams of 3+, the max term is the mean of the others). Fold start, seeded swap local search, random restarts; deterministic for a given seed.
- **Config:** every constant is in `pairingConfig.ts`. **`LAMBDA_GAP` defaults to 0.1, not the 0.5 first proposed:** the club-mean blend shrinks skill differences, so 0.5 outweighed strength variance and paired 5+5 with 1+1 on the example roster (spread 1.6). At 0.1 the same roster gives spread 0.08.
- **Stored skill:** `Entrant.avgSkill` stays the mean of members' stored (rounded) levels, so what is shown and used for seeding doesn't change. The blended score is used only for balancing and the balance indicator.
- **Partner history** is derived from confirmed Entrants of the club's other non-cancelled tournaments — nothing is written on preview or reshuffle. **Reserve history** is `Tournament.reserveMembershipId`, written at finalization.
- **Odd DOUBLES roster:** the admin must choose before pairing — **Rotating trio** (below), **Reserve** (the player with the fewest past sit-outs, then lowest confidence, then a seeded pick, sits out; recorded on confirm) or **Wait** (pairing blocked until the count is even). `Tournament.oddPlayerStrategy` is cleared whenever the roster changes, so an odd count warns again. TEAM format keeps the existing "must divide by teamSize" rule.
- **Reshuffle** is stateless: the client echoes `seed`, `refill` and `shownKeys`; the server rebuilds the candidate pool, returns an unseen pairing within `bestCost + max(0.05, 10%·bestBalanceCost)` that shares the fewest pairs with the current one (rebuilding once with a new seed and more restarts if the pool is exhausted), and otherwise says "No other equally balanced pairing available." Admins can lock teams and loosen the tolerance for one reshuffle. Each reshuffle that returns a pairing writes a `PairingReshuffleLog` row; ratings and history are never touched.

## Rotating trio and reserve substitution (stage 2)

- **Pairing:** `findBestTrioPairings` tries each candidate as the player left out (every unlocked player in small rosters; the 6 least certain plus the 6 nearest the median skill in large ones), pairs the rest, then places the extra player on whichever team gives the lowest overall cost. A trio's strength is the **mean of its three pairs' strengths** (gap likewise), not the weaker-member formula used for fixed teams of three. Locked pairs are never left out or joined. The runner-up (leave-out, placement) combinations form the Reshuffle pool, so Reshuffle can change who is in the trio.
- **Entrant:** the trio is one `Entrant` with three members, so it is one team in the round robin, the knockout bracket and standings, and all three count as champions.
- **Lineup:** `MatchLineup` rows record who actually played a side when that isn't the whole entrant. The trio's two fielded members are assigned when each match is scheduled (`createRoundMatches`, so knockout rounds are covered as they are generated): the two with the most sit-outs so far play, ties broken by closeness to the opponent's strength, then id — everyone sits out about one match in three (exactly two in six). A trio is a 3-member entrant in a DOUBLES tournament only; TEAM tournaments' 3-member entrants have no lineups. Admins can override a match's lineup until it has a result (`PUT /api/matches/:id/lineup`).
- **Reserve substitution:** with the Reserve strategy an admin can substitute the reserve for one player of a team in one match (`POST/DELETE /api/matches/:id/substitution`); it is stored as a `MatchSubstitution` plus the effective `MatchLineup`. The team's regular members don't change.
- **Consumers:** the leaderboard, activity feed (card names/players, milestones), tournament page and live-scoring page read the lineup, so a benched trio member or a substituted-out player isn't credited with a result and a substitute is.
- **History:** pair history counts all three pairs inside a trio, recorded only when the entrants are created at confirmation.

## Consequences

- The tolerance's relative part scales with the best pairing's *balance* cost (strength variance + gap), not its total cost. Scaling with the total let a constant low-confidence penalty (nobody has peer ratings yet) make "equally balanced" much looser than intended. The 0.05 absolute floor still applies.
- Existing tests that pinned the exact snake-draft partition for TEAM format now assert properties (partition, avgSkill) instead.
- Rivalry/head-to-head stats in the activity feed still treat a trio's three members as a unit rather than using the per-match lineup.
- Schema additions ship as two migrations, applied to the live database manually: `20261023000000_balanced_pairing` (`oddPlayerStrategy`, `reserveMembershipId`, `PairingReshuffleLog`) then `20261024000000_rotating_trio` (the `TRIO` enum value, `MatchLineup`, `MatchSubstitution`).
