# Hit-a-Smash Social Activity Feed MVP Plan

## 1. Goal

Add a lightweight social layer to Hit-a-Smash that makes the app feel active and fun without turning it into a general-purpose social network.

The MVP should answer:

> **What has been happening in my badminton club?**

The feed should be generated from badminton data that players or club admins have recorded in the app, especially match results and tournament updates.

**Important:** the social layer is not real-time. Hit-a-Smash does not require players to enter scores while a match is being played. Activity is created or refreshed only when someone records or updates the relevant match or tournament data.

---

## 2. MVP Principles

- Club-first, not global
- Mostly automatic content derived from saved app data
- No social feature depends on live or real-time score entry
- Match results are the main feed content
- Lightweight interaction through emoji reactions
- No comments or direct messaging in MVP
- No manual social posts in MVP
- No rivalry/head-to-head feed system
- No point-by-point social highlights
- Reuse existing tournament, entrant, match, and membership data
- Keep the feed useful, not noisy

---

## 3. MVP Scope

### Included

1. Match result feed cards
2. Emoji reactions
3. Automatic match highlight badges
4. Tournament lifecycle feed events
5. Player milestones
6. Doubles partnership milestones
7. Club-only activity feed
8. Navigation from feed items into match, player, and tournament screens
9. Match timestamps needed for feed ordering and stats

### Not Included

- Comments
- Replies
- Manual posts
- Photos/videos
- Followers/following
- Global feed
- Direct messages
- Rivalry feed events
- Head-to-head social posts
- Point-by-point social highlights
- Full achievement/badge system
- Notification system
- Reaction notifications
- Sharing outside the app

---

# 4. Feed Structure

## Club Activity Feed

Each user sees activity for their currently selected club.

Suggested tab:

**Activity**

Feed order:

- Newest first
- Paginated
- Only show activity belonging to the active club

Possible future filters:

- All
- Matches
- Tournaments
- Milestones

Filters are not required for MVP.

---

# 5. Feed Event Types

Use a small number of event types.

```prisma
enum ActivityType {
  MATCH_COMPLETED
  TOURNAMENT_STARTED
  KNOCKOUT_STARTED
  TOURNAMENT_COMPLETED
  PLAYER_MILESTONE
  PARTNERSHIP_MILESTONE
}
```

---

# 6. Match Result Feed Card

When a player or admin records a completed match result, Hit-a-Smash creates or updates one activity event for that match.

The activity does **not** depend on the score being entered during play.

## Singles Example

```text
🏸 MATCH RESULT

Alex
      21 - 17
Sam

Friday Night Singles · Quarterfinal

🔥 6   👏 4   😮 1   +
```

## Doubles Example

```text
🏸 MATCH RESULT

Alex & Sam
        2 - 1
Omar & Jack

21-18 · 17-21 · 21-16

🔄 Comeback   🔥 3 Win Streak

Friday Night Doubles · Semifinal

🔥 8   👏 5   ❤️ 2   +
```

## Match Card Requirements

Show:

- Player or pair names
- Match result
- Game scores where available
- Tournament name
- Tournament stage/round
- Automatic highlight badges
- Reaction counts
- Relative activity timestamp based on when the result/update was recorded
- Link to match details

### Interaction

- Tap player → Player profile
- Tap tournament → Tournament screen
- Tap card → Match details
- Tap reaction → React/change reaction

---

# 7. Emoji Reactions

Use a fixed reaction set.

```prisma
enum ReactionType {
  FIRE
  CLAP
  WOW
  STRONG
  HEART
}
```

UI mapping:

- 🔥 Great match
- 👏 Well played
- 😮 Wow
- 💪 Strong performance
- ❤️ Love it

## Reaction Rules

- One reaction per user per activity item
- User can change their reaction
- Tapping the same reaction again removes it
- Show reaction counts on the card
- Show the current user's selected reaction
- Do not allow arbitrary emojis in MVP
- No negative/mocking reaction set in MVP

---

# 8. Automatic Match Highlight Badges

Badges are metadata shown inside the match card.

They should **not** create separate feed events.

Start with only four:

### 🔥 Win Streak

Examples:

- 3 Win Streak
- 5 Win Streak

Suggested MVP trigger:

- Show when streak is 3 or greater

---

### 🔄 Comeback

For best-of-3 matches:

- Player/pair loses Game 1
- Then wins the match

Example:

```text
16-21 · 21-17 · 21-19
🔄 Comeback
```

---

### 😮 Close Game

Suggested rules:

Mark the match if at least one game ends with a very small margin.

Examples:

- 21-19
- 22-20
- 23-21
- 30-29

Keep the exact rule configurable.

---

### 🏆 Final

Show when the match is the tournament final.

Example:

```text
🏆 Final
```

---

# 9. Tournament Feed Events

Only important tournament milestones should appear in the feed.

Do not create feed entries for every enrollment.

## Tournament Started

```text
🚀 Friday Night Doubles has started

8 players · 4 pairs
Group + Knockout

View tournament →
```

Trigger:

- A player/admin saves the tournament status as `ACTIVE`
- The feed event is generated at that time; it does not need to happen when play physically begins

---

## Knockout Stage Started

Only for Group + Knockout tournaments.

```text
🔥 Knockout stage is set

4 teams have advanced.

View bracket →
```

Trigger:

- The tournament data is updated to indicate that the knockout stage has been determined
- This can be entered after the relevant group matches are finished

---

## Tournament Completed

This should be a visually stronger card.

```text
👑 TOURNAMENT CHAMPIONS

🏆 Alex & Sam

Friday Night Doubles

5 matches · 5 wins

🔥 18   👏 12   ❤️ 7

View tournament →
```

Trigger:

- A player/admin records the tournament as `COMPLETED`
- The champion/result data is already available in the saved tournament/match records

---

# 10. Player Milestones

Player milestones add variety to the feed without requiring manual posting.

Keep the milestone list small.

## MVP Milestones

### Match Count

- First match
- 10 matches
- 25 matches
- 50 matches

### Win Streak

- 3 consecutive wins
- 5 consecutive wins

### Tournament

- First tournament win

## Example

```text
🎉 25 Matches Played

Alex has played their 25th Hit-a-Smash match.

👏 8   ❤️ 3
```

Do not create milestone posts for every small stat change.

---

# 11. Doubles Partnership Milestones

Because badminton doubles partnerships matter, selected pair milestones should appear in the feed.

## MVP Partnership Milestones

- 5 wins together
- 10 wins together
- 25 wins together
- 5 consecutive wins together

## Example

```text
🤝 10 Wins Together

Alex & Sam have reached
10 doubles wins as partners.

🔥 7   👏 11   ❤️ 3
```

The pair does not need to exist as a permanent Team entity.

Partnership stats can be derived from match entrant memberships.

---

# 12. Database Changes

## ActivityEvent

Suggested model:

```prisma
model ActivityEvent {
  id                String       @id @default(cuid())
  clubId            String
  type              ActivityType

  matchId           String?
  tournamentId      String?
  membershipId      String?

  metadata          Json?
  dedupeKey         String       @unique

  createdAt         DateTime     @default(now())

  reactions         ActivityReaction[]

  @@index([clubId, createdAt])
}
```

### Purpose of `metadata`

Use JSON for event-specific values without adding many nullable columns.

Example player milestone:

```json
{
  "milestone": "MATCH_COUNT",
  "value": 25
}
```

Example partnership milestone:

```json
{
  "milestone": "PARTNERSHIP_WINS",
  "value": 10,
  "membershipIds": ["member1", "member2"]
}
```

---

## ActivityReaction

```prisma
model ActivityReaction {
  id           String        @id @default(cuid())
  activityId   String
  membershipId String
  type         ReactionType
  createdAt    DateTime      @default(now())

  activity     ActivityEvent @relation(
    fields: [activityId],
    references: [id],
    onDelete: Cascade
  )

  @@unique([activityId, membershipId])
  @@index([activityId])
}
```

---

# 13. Match Record Timestamps

The social layer should track **when data was recorded or updated**, not require the actual real-world start/completion time of the match.

Suggested fields:

```prisma
createdAt        DateTime @default(now())
updatedAt        DateTime @updatedAt
resultRecordedAt DateTime?
```

`resultRecordedAt` means: **when a completed result was first saved in Hit-a-Smash**.

It does not mean the exact time the real-world match ended.

## Why

Useful for:

- Activity feed ordering
- Knowing when a result was added
- Recent app updates
- Player match history
- Partnership history
- Tournament summaries

When a completed result is saved:

1. Validate and save the result
2. Set `resultRecordedAt` if this is the first completed result
3. Determine the winner from the saved data
4. Create or update the `MATCH_COMPLETED` activity event
5. Recalculate relevant player milestones
6. Recalculate relevant partnership milestones
7. Calculate display badges from the saved match/game data

If the result is edited later, update the existing feed event rather than creating a duplicate.

---

# 14. Optional User Profile Change

Add an optional avatar.

```prisma
avatarUrl String?
```

Fallback:

- Profile image if available
- Otherwise initials

This will make the activity feed substantially easier to scan visually.

---

# 15. Event Generation

Feed events should be generated from **saved domain updates**, not from live gameplay and not directly from UI rendering.

The system should use an idempotent **upsert** approach so delayed edits are safe.

Match example:

```text
recordOrUpdateMatchResult()
    ↓
validate + save result
    ↓
upsert MATCH_COMPLETED ActivityEvent
    ↓
recalculate display badges
    ↓
check/recalculate milestones
    ↓
return saved match
```

Tournament example:

```text
updateTournamentStatus(ACTIVE)
    ↓
save tournament update
    ↓
upsert TOURNAMENT_STARTED ActivityEvent
```

This means a player can enter a result immediately, later that evening, or another day. The social layer behaves the same way once the data is saved.

No WebSocket, live scoring stream, real-time event bus, or point-by-point input is required for the MVP.

---

# 16. Delayed Updates and Corrections

Hit-a-Smash should assume that badminton data may be entered after the real-world event.

Examples:

- A player enters the match result 30 minutes later
- An admin fills in several tournament results at the end of the session
- A score is corrected the next day
- A tournament is marked completed after everyone has gone home

The activity feed must still work correctly.

## Rules

- Feed content is based on the **latest saved data**
- Updating a match updates its existing activity card
- Correcting a winner should also correct the feed card
- Reaction data should remain attached to the same activity event when a result is corrected
- Do not create a new social post just because the underlying match was edited
- Milestones should be recalculated when relevant historical data changes
- The displayed activity time can represent when the result/activity was recorded, not necessarily when the physical match occurred

This keeps the MVP independent of real-time input.

---

# 17. Duplicate Protection

Every generated event must have a deterministic `dedupeKey`.

Examples:

```text
match-completed:{matchId}

tournament-started:{tournamentId}

knockout-started:{tournamentId}

tournament-completed:{tournamentId}

player-match-count:{membershipId}:25

player-win-streak:{membershipId}:5

partnership-wins:{memberAId}:{memberBId}:10
```

This prevents the same feed event being created twice if a backend action is retried.

Always sort partnership member IDs before generating the key.

---

# 18. Suggested API Endpoints

## Feed

```http
GET /api/clubs/:clubId/activity
```

Query params:

```text
cursor
limit
```

Response should include enough display data to render the card without many extra requests.

---

## React

```http
POST /api/activity/:activityId/reaction
```

Body:

```json
{
  "type": "FIRE"
}
```

---

## Remove Reaction

Either:

```http
DELETE /api/activity/:activityId/reaction
```

or let POST toggle the same reaction.

---

# 19. Feed Response Shape

Suggested structure:

```ts
type ActivityFeedItem = {
  id: string
  type: ActivityType
  createdAt: string

  match?: {
    id: string
    stage?: string
    round: number
    entrants: Array<{
      id: string
      players: Array<{
        membershipId: string
        name: string
        avatarUrl?: string
      }>
    }>
    winnerId?: string
    scores: Array<{
      scoreA: number
      scoreB: number
    }>
  }

  tournament?: {
    id: string
    title: string
    format: string
    structure: string
  }

  badges?: Array<{
    type: string
    label: string
  }>

  reactions: {
    FIRE: number
    CLAP: number
    WOW: number
    STRONG: number
    HEART: number
  }

  myReaction?: ReactionType

  metadata?: Record<string, unknown>
}
```

---

# 20. Frontend Components

Suggested component structure:

```text
ActivityScreen

ActivityFeed
  ActivityCard
    MatchActivityCard
    TournamentActivityCard
    PlayerMilestoneCard
    PartnershipMilestoneCard

ReactionBar
ReactionPicker
PlayerAvatar
PlayerPair
ActivityBadge
```

Reuse common card structure across activity types.

Avoid making each event look like a completely different screen.

---

# 21. Feed Card Priority

Visual priority:

1. Players / champion / milestone subject
2. Match result or main event
3. Scores
4. Highlight badges
5. Tournament context
6. Reactions
7. Timestamp

Match cards should visually dominate the feed because matches are the main activity in Hit-a-Smash.

---

# 22. Pagination

Use cursor pagination rather than page numbers.

Suggested ordering:

```text
createdAt DESC
id DESC
```

Suggested page size:

```text
20 items
```

Load more when scrolling near the bottom.

---

# 23. MVP Implementation Order

## Phase 1 — Data Foundation

- Add Match record/update timestamps
- Add ActivityEvent
- Add ActivityReaction
- Add enums
- Add avatarUrl if desired
- Add indexes
- Create event service/helper

---

## Phase 2 — Match Feed

- Generate/upsert MATCH_COMPLETED events when results are recorded or edited
- Build activity query
- Build Activity screen
- Build MatchActivityCard
- Navigate to match/tournament/player screens

This is the first usable version.

---

## Phase 3 — Reactions

- Add reaction endpoint
- Add reaction bar
- Add reaction picker
- Add optimistic UI updates
- Enforce one reaction per member

---

## Phase 4 — Match Badges

Implement:

- Win streak
- Comeback
- Close game
- Final

Badges should be computed in one reusable service.

---

## Phase 5 — Tournament Events

Implement:

- TOURNAMENT_STARTED
- KNOCKOUT_STARTED
- TOURNAMENT_COMPLETED

Create special champion card for completed tournaments.

---

## Phase 6 — Player Milestones

Implement:

- First match
- 10 matches
- 25 matches
- 50 matches
- 3-win streak
- 5-win streak
- First tournament win

---

## Phase 7 — Partnership Milestones

Implement:

- 5 wins together
- 10 wins together
- 25 wins together
- 5 consecutive wins together

---

# 24. MVP Acceptance Criteria

The MVP is complete when:

### Feed

- User can open their club activity feed
- Feed loads newest activity first
- Feed supports pagination
- User only sees activity from the selected club

### Matches

- Recording a completed match result creates exactly one feed event
- Editing that result updates the same feed event rather than creating another
- Feed functionality works when results are entered after the real-world match has ended
- Singles matches render correctly
- Doubles matches render correctly
- Best-of-3 scores render correctly
- Tournament and round information is displayed

### Reactions

- User can react to an activity
- User can change their reaction
- User can remove their reaction
- Reaction counts update correctly
- Only one reaction per user per activity is stored

### Badges

- Win streak badge works
- Comeback badge works
- Close game badge works
- Final badge works

### Tournament Activity

- Tournament started event is generated
- Knockout stage event is generated where applicable
- Tournament completed/champion event is generated

### Milestones

- Player milestone events do not duplicate
- Partnership milestone events do not duplicate

### Navigation

- Match activity opens match details
- Tournament activity opens tournament details
- Player tap opens player profile

---

# 25. Success Metrics

Track basic usage after release.

Useful metrics:

- % of active club members opening Activity
- Activity feed views per week
- Reactions per completed match
- % of completed matches receiving at least one reaction
- Unique users reacting each week
- Most-used reaction type
- Tournament activity engagement

Do not overbuild analytics for MVP.

---

# 26. Future Features — Explicitly Deferred

Consider later only if the Activity MVP is actually used.

### Possible V2

- Comments
- Push notifications
- Mentioning players
- External match-card sharing
- Club announcements
- Photos
- Challenge/rematch button
- More achievements
- Activity filters
- Multiple-club combined feed

### Not Needed Yet

- Followers
- Global social graph
- DMs
- Public profiles outside clubs
- Rivalry social events
- Point-by-point feed stories

---

# 27. Final MVP Definition

Hit-a-Smash Activity MVP is:

> **A club-based badminton activity feed automatically generated from matches, tournaments, and selected milestones, with lightweight emoji reactions.**

The first release should contain:

1. Match result cards
2. Emoji reactions
3. Four automatic match badges
4. Tournament start/knockout/champion events
5. Selected player milestones
6. Selected doubles partnership milestones
7. Club-only feed
8. Navigation into the existing badminton data

No comments, manual posts, followers, DMs, rivalry posts, or point-by-point social highlights.

The badminton data players record creates the social content.

**No part of this MVP requires real-time match input.** Players and admins can update results when convenient, and Hit-a-Smash generates or refreshes the social activity from the latest saved data.
