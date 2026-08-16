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
A member who has completed onboarding (submitted a skill level). Only active members count toward the 4-member tournament threshold and can be entrants.
_Avoid_: Member (when onboarding status specifically matters — say "active member" or "pending member")

**Removed member**:
A member taken out of the club, either by an admin or by leaving voluntarily — same soft-removal mechanism either way. Their Membership row (and any tournament/match history pointing to it) stays intact for historical accuracy; they just lose active standing and disappear from the roster for new tournaments. Only non-admin members can be removed or can leave — admins can't be removed and can't leave, by anyone, including themselves. There's no demotion in this version, so exiting an admin from a club (by force or by choice) would be demotion by another name.

**Skill level**:
A member's self-assessed ability (1-5), set once during onboarding and editable afterward by the member themselves or by any admin. Changing it only affects future tournaments — each Entrant snapshots the skill level it was created with, so a change never retroactively alters a tournament that's already been seeded.

**Admin**:
A member with elevated standing in a club — can create tournaments, promote other active members to admin, remove non-admin members, regenerate the club's invite code, and change any member's skill level. A club can have multiple admins simultaneously; the creator becomes the first one automatically. Promotion is one-way in this version: any current admin can promote any active member to admin, but there's no demotion yet.
_Avoid_: Owner, organizer

**Club deletion**:
An admin can delete a club. If the club has never had a tournament created in it, deletion is real — the club and its memberships are actually erased, since there's no tournament history to protect. If the club has any tournament history at all, deletion is soft — same principle as removed members and corrected matches: the club is archived (hidden from active lists, invite code stops working) but every tournament/match record stays intact in the database.

**Invite code**:
The code a club's admins share so new members can join. Regenerable by any admin — regenerating immediately invalidates the old code for new joins, but has no effect on people who already joined with it.

**Bye**:
An entrant automatically advancing to the next round with no match played, because the round had an odd number of entrants. Decided at the moment the round is generated, not something anyone records a result for.
_Avoid_: Walkover

**Entrant**:
A competing side in a tournament — one member for SINGLES, a pair for DOUBLES, or a group of `teamSize` members for TEAM. The same concept regardless of format; there's no separate "Player" or "Team" vocabulary.

**Tournament-ready club**:
A club with at least 4 active members. This is a flat floor on the club itself, not a per-format minimum — it's what unlocks the "Create tournament" action at all, regardless of which format gets chosen afterward. Whether a specific format/teamSize combination actually has enough people to divide evenly into entrants is a separate, later check.

**Valid match score**:
A recorded score must be a real, reachable badminton result, not just "two different numbers." The winner's score is 21 with the loser at 19 or below; or, once the loser has reached 20 (deuce), the winner must lead by exactly 2 (22-20, 23-21, ... 29-27); or the winner reaches the hard cap of 30, in which case the loser must be exactly 29. Nothing above 30 for either side is valid.

**Match result correction**:
A decided match's result can be corrected by an admin or either player in that match. The correction cascades — downstream matches generated because of the old result are deleted and regenerated from the corrected outcome — but only through rounds that are still undecided. If a downstream match has itself already been decided, the correction is blocked; the bracket has moved past a point it can cleanly unwind from.

**Tournament lifecycle**:
A tournament is ACTIVE from the moment it's created (entrants and round 1 are seeded atomically at creation — there's no unpublished/draft phase) until either only one entrant remains undefeated (COMPLETED), or an admin cancels it (CANCELLED). Cancelling doesn't erase anything — whatever results were already recorded stay exactly as they are, same principle as every other historical record in this app.
