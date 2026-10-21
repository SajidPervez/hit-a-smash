# Hit-a-Smash

A web app for badminton clubs to run skill-balanced tournaments (singles, doubles, or team) across multiple clubs per user.

## Language

**Selected club**:
The club a member is currently viewing/acting in, when they belong to more than one club. Pure UI/session state — carries no meaning about their standing in that club.
_Avoid_: Active club

**Member**:
A user with a Membership record in a club, regardless of onboarding status. Someone who just joined via invite code and hasn't submitted a skill level yet is still a member — just a pending one.
_Avoid_: User (when club context matters)

**Active member**:
A member who has completed onboarding (submitted a skill level). Only active members count toward the 4-member tournament threshold and can enroll in a tournament — see **Enrollment**. Being active makes someone *eligible*; it doesn't make them an Entrant in any particular tournament.
_Avoid_: Member (when onboarding status specifically matters — say "active member" or "pending member")

**Removed member**:
A member taken out of the club, either by an admin or by leaving voluntarily — same soft-removal mechanism either way. Their Membership row (and any tournament/match history pointing to it) stays intact for historical accuracy; they just lose active standing and disappear from the roster for new tournaments. Only non-admin members can be removed or can leave — admins can't be removed and can't leave, by anyone, including themselves. There's no demotion in this version, so exiting an admin from a club (by force or by choice) would be demotion by another name.

**Skill level**:
A member's ability (1-5), named Beginner through Competitive. Three inputs feed it: the member's **self-assessment** (their own baseline, editable by them on the Profile page), **member ratings** from other active members, and an optional **admin override**. The displayed (and pairing-relevant) club skill is the **effective** level: the admin override when one is set, otherwise the calculated level — the average of the self-assessment and every member rating, rounded to a whole number. Changing any input only affects future tournaments — each Entrant snapshots the skill level it was created with, so a change never retroactively alters a tournament that's already been seeded (the Manage skill dialog says so when the player is enrolled in a tournament whose draw already exists).

**Admin override**:
An explicit club-skill value set by an admin through **Manage skill**. It wins over the calculated level; clearing it returns the member to the calculated value. Players can't set or clear an override — not through the UI and not through direct API calls (the player-facing skill-level endpoint writes only the caller's own self-assessment). A self-assessment change never replaces an active override; it stays saved underneath and takes effect again once the override is cleared.

**Member rating**:
One active member's 1-5 assessment of another active member of the same club, submitted through **Manage skill**. Anyone who has completed onboarding can rate anyone other than themselves; submitting replaces the rater's previous rating rather than stacking. One rater contributes exactly one rating per member. Ratings are private: only the aggregate (average + count) is shown, never who rated what.

**Manage skill**:
The single skill-management entry point on a member row. Opens a dialog (bottom sheet on mobile) with up to two independent sections — **Club skill** (an admin sets the override or clears it; the player themselves edits nothing here — their baseline lives on the Profile page) and **Your rating** (the viewer's own assessment, for anyone other than the player). Each section has its own save action; the row refreshes in place after a save.

**Self-assessment**:
The player's own 1-5 view of their play level, edited on the Profile page under "Your self-assessment". It is one input to the calculated club skill — the profile displays the effective club skill read-only alongside it.

**Skill-change activity**:
Whenever an admin adjustment or a rating submission moves a member's effective club skill, a SKILL_CHANGED activity event records club, player, previous/new levels, source, actor (explicit adjustments only — rating-driven changes never name a rater), and timestamp. Same-value retries and unchanged averages record nothing.

**Onboarding tour**:
The one-time spotlight walkthrough of the club dashboard shown the first time a member opens a club after completing onboarding. It anchors to real page elements — the invite code (admins), the tournaments card, and the members card — with role-appropriate copy. Finished or skipped once per *person* (stored on the User, not per membership), so a second club never replays it.
_Avoid_: Tutorial, coach marks (implementation details, not the concept).

**Setup checklist**:
The admin-only "Get started" card at the top of a club dashboard listing that club's remaining setup steps — skill level (already done by onboarding), recruiting up to the 4-active-member tournament floor, and creating the first tournament. Items are computed from real club state, never tracked separately. Dismissing hides it for that membership in that club only; another club's checklist is unaffected.
_Avoid_: Onboarding (that's the skill-level step), tour (that's the **Onboarding tour**).

**Admin**:
A member with elevated standing in a club — can create tournaments, promote other active members to admin, remove non-admin members, regenerate the club's invite code, and change any member's skill level. A club can have multiple admins simultaneously; the creator becomes the first one automatically. Promotion is one-way in this version: any current admin can promote any active member to admin, but there's no demotion yet.
_Avoid_: Owner, organizer

**Club deletion**:
An admin can delete a club. If the club has never had a tournament created in it, deletion is real — the club and its memberships are actually erased, since there's no tournament history to protect. If the club has any tournament history at all, deletion is soft — same principle as removed members and corrected matches: the club is archived (hidden from active lists, invite code stops working) but every tournament/match record stays intact in the database.

**Invite code**:
The code a club's admins share so new members can join. Regenerable by any admin — regenerating immediately invalidates the old code for new joins, but has no effect on people who already joined with it.

**Court**:
A physical court a club admin adds to the club (e.g. "Court 1"). While a tournament is active, an admin can assign courts to its undecided matches; a court can host at most one undecided match at a time across the whole club — assigning it elsewhere is rejected until the first match is decided (which frees the court). Removing a court clears any match assignments pointing at it.

**Tournament start date**:
An optional date an admin sets on a tournament while it's still changeable (ENROLLING, ACTIVE, or PAUSED). Saving a new or changed date emails every active member of the club with the date and a link to the tournament; re-saving the identical date sends nothing. Clearing the date also emails no one.

**Bye**:
Knockout-bracket-only: an entrant automatically advancing to the next round with no match played, because the round had an odd number of entrants. Decided at the moment the round is generated, not something anyone records a result for.
_Avoid_: Walkover, Rest round (that's the group-stage equivalent — see **Rest round** — and is not interchangeable with Bye)

**Rest round**:
Group-stage-only: the round in which an entrant has no opponent, because the group has an odd number of entrants and the round-robin schedule rotates one entrant out each round. Counts as neither a win nor a loss for standings purposes. Unlike a Bye, it doesn't advance anyone anywhere — it's just a round with no match.
_Avoid_: Bye (that's the knockout-bracket equivalent and carries advancement semantics Rest round doesn't have)

**Entrant**:
A competing side in a tournament — one member for SINGLES, a pair for DOUBLES, or a group of `teamSize` members for TEAM. The same concept regardless of format; there's no separate "Player" or "Team" vocabulary.

**Tournament-ready club**:
A club with at least 4 active members. This is a flat floor on the club itself, not a per-format minimum — it's what unlocks the "Create tournament" action at all, regardless of which format gets chosen afterward. It only gates opening a tournament for Enrollment, not whether enough people actually enroll — whether the *enrolled* count divides evenly into entrants (and, for group-knockout, meets the Knockout cutoff) is a separate, later check at finalization.

**Enrollment**:
The record of one active member opting into a specific tournament while it's still in its ENROLLING phase. Created either by the member themselves (self-enroll) or by an admin acting on their behalf (see **Admin-enrolled**). A member can self-unenroll, and an admin can bench/remove any enrolled member — both only while still ENROLLING. Only enrolled members are candidates to become Entrants when the tournament is finalized; enrollment itself carries no pairing information.

**Admin-enrolled**:
An Enrollment created by an admin directly enrolling an active member, rather than the member self-enrolling. Same resulting state as self-enrollment — there's no different tier of "enrolled" — this just names *who* took the action, typically used to fix the numbers when finalizing (e.g. the enrolled count doesn't divide evenly and an admin pulls in one more active member to make it work).
_Avoid_: Invite (too easily read as "notify," when this is a direct, deterministic enrollment — the member doesn't need to do anything further)

**Match**:
A single scheduled encounter between two entrants. What decides it depends on the Tournament's structure: for a single-elimination round, it's the outcome of one badminton contest to 21 (win by 2, hard cap 30), scored directly on the Match. For a group-stage pairing or a knockout tie, it's decided by whichever entrant wins 2 of up to 3 Games — not a series of separate matches.
_Avoid_: assuming every Match has Games — only group-stage and knockout Matches do; see **Game**.

**Game**:
One badminton contest to 21 (win by 2, hard cap 30) within a group-stage or knockout Match. Exists only for those two stages — a single-elimination Match is scored directly, with no Game underneath it.

**Valid game score**:
_Renamed from "Valid match score" — this always validated a single game's score; the name just didn't say so until Matches could contain more than one Game._
A recorded score must be a real, reachable badminton result, not just "two different numbers." The winner's score is 21 with the loser at 19 or below; or, once the loser has reached 20 (deuce), the winner must lead by exactly 2 (22-20, 23-21, ... 29-27); or the winner reaches the hard cap of 30, in which case the loser must be exactly 29. Nothing above 30 for either side is valid. Applies per Game.

**Match result correction**:
A decided match's result can be corrected by an admin or either player in that match. The correction cascades — downstream matches generated because of the old result are deleted and regenerated from the corrected outcome — but only through rounds that are still undecided. If a downstream match has itself already been decided, the correction is blocked; the bracket has moved past a point it can cleanly unwind from. This applies across stages too: correcting a group-stage match after its Knockout cutoff already produced a bracket re-seeds and regenerates that bracket, but only if no knockout match has been decided yet — the same "blocked once downstream has a result" rule, just with the group stage as the upstream side.

**Forfeit**:
Group-stage-only: when an entrant retires mid-match, the match is recorded as a loss for the forfeiting entrant. Any Games that already reached a valid final score before the retirement still count toward point ratio; an abandoned, unfinished Game is discarded entirely — it counts toward neither entrant's point ratio. (Deadline-based forfeit — auto-losing a pairing that's never been played at all by a cutoff date — is a documented future extension of this same policy, not yet built: no deadline tracking exists in this version.)

**Knockout cutoff**:
The number of top-ranked group-stage entrants (a power of 2, e.g. 4/8/16) that advance to the knockout bracket. Chosen by the organizer when creating the tournament, alongside format and teamSize — so the bracket shape (e.g. QF/SF/Final for a cutoff of 8) is fixed from the start. Unlike format/teamSize, it can't be validated at creation, since the entrant count isn't known until Enrollment closes — it's checked at finalization instead (cutoff must be ≤ the number of entrants finalization would produce).

**Tournament lifecycle**:
A tournament starts in ENROLLING the moment an admin creates it — format, teamSize, and (for group-knockout) Knockout cutoff are set at this point, but no Entrants or Matches exist yet. While ENROLLING, active members can self-enroll or self-unenroll, and an admin can additionally create an Admin-enrolled Enrollment or bench/remove any enrolled member. The admin finalizes when ready: the system auto-pairs the enrolled roster into proposed Entrants (balanced by skill — see docs/adr/0004), the admin can reshuffle who's paired with whom (moving members between entrants isn't the same as changing who's enrolled — that only happens back in ENROLLING), and confirming atomically creates the Entrants and generates round 1 (single-elimination) or the full group-stage schedule (group-knockout), moving the tournament to ACTIVE. Finalization is rejected if the enrolled count is below the 4-member floor, doesn't divide evenly by teamSize, or (group-knockout) is smaller than the Knockout cutoff.

From ACTIVE, cancelling (CANCELLED) is available to an admin at any point and doesn't erase anything — whatever results were already recorded stay exactly as they are, same principle as every other historical record in this app. What COMPLETED means depends on structure: for single-elimination, it's reached once only one entrant remains undefeated. For group-knockout, the Knockout cutoff's bracket is generated automatically once every group pairing has a result, and COMPLETED is reached once the bracket's Final is decided.
