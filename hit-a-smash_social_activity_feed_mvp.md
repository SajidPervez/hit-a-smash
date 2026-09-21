# Hit-a-Smash Social Activity Feed MVP

## 1. Goal

Add a lightweight social layer to **Hit-a-Smash** that makes the app feel active and fun without turning it into a general-purpose social network.

The core question the feature should answer is:

> **What has been happening in my badminton club since I last checked?**

The activity feed is generated from badminton data that players or club admins save in the app.

**Important:** no social feature in this MVP depends on real-time input.

Players can enter match results, tournament updates, or corrections whenever convenient. Once that data is saved, Hit-a-Smash generates or refreshes the relevant activity.

---

## 2. Product Principles

- Club-first, not global
- Mostly automatic content
- No feature depends on live score entry
- Match results are the main activity type
- Social activity is generated from saved badminton data
- Emoji reactions provide lightweight social interaction
- Home gives a summary; Activity has the full feed
- Freshness is more important than infinite scrolling
- Players should quickly know what changed since their last visit
- Delayed updates and corrections are expected
- No comments, DMs, followers, or manual social posting in MVP

---

## 3. MVP Scope

### Included

1. Match result activity cards
2. Emoji reactions
3. Automatic match highlight badges
4. Tournament lifecycle events
5. Player milestones
6. Doubles partnership milestones
7. Club-only activity feed
8. Separate Activity page
9. Compact Home activity preview
10. Freshness system
11. `Since your last visit`
12. `NEW` and `UPDATED` activity states
13. `You're all caught up` divider
14. Activity navigation freshness indicator
15. Rule-based activity digest
16. Delayed-result and correction handling
17. Navigation into match, tournament, and player screens

### Not Included

- Live scoring dependency
- WebSockets
- Real-time event streams
- Point-by-point social stories
- Rivalry feed events
- Head-to-head social posts
- Comments
- Replies
- Manual social posts
- Photos/videos
- Followers/following
- Global feed
- Direct messages
- Reaction notifications
- Full achievement system
- External social sharing
- AI-generated feed summaries

---

# 4. Navigation and Placement

## Home

Home should contain a **compact activity preview**, not the full feed and not a scrolling ticker.

Example:

```text
CLUB ACTIVITY

✨ 6 new updates since your last visit

🏸 4 match results
🏆 1 tournament update
🤝 1 partnership milestone

View Activity →
```

If there is one high-value update:

```text
CLUB ACTIVITY

🏆 Friday Doubles semifinals are set

+ 3 new match results

View updates →
```

Home should remain focused on:

- Current tournament
- Next match
- Useful actions
- Short activity summary

---

## Activity Page

The full feed should live on a dedicated Activity page.

Example:

```text
Activity

✨ SINCE YOUR LAST VISIT
6 new updates

NEW
────────────────────────

🏸 Match result

🏸 Match result

🏆 Tournament update

🤝 Partnership milestone


──── ✓ You're all caught up ────


EARLIER

Yesterday
Saturday
Friday
...
```

This makes it obvious when the player has seen everything new.

---

## Activity Navigation Indicator

When fresh activity exists, show a subtle indicator:

```text
Activity ●
```

Prefer a dot over a large unread counter.

Avoid:

```text
Activity 37
```

Hit-a-Smash should feel like a sports club app, not an email inbox.

---

# 5. Freshness Model

The activity feed should focus on:

> **What changed since I last checked?**

Freshness is based on when information was recorded or meaningfully changed in Hit-a-Smash.

It is **not** based on when the real-world match physically happened.

---

## Freshness States

### NEW

An activity created after the player's last Activity visit.

```text
● NEW

🏸 Alex & Sam defeated Omar & Jack
21-18 · 21-16
```

---

### UPDATED

An activity the player may already have seen, but whose underlying badminton data was meaningfully corrected.

```text
↻ UPDATED

🏸 Alex & Sam defeated Omar & Jack
21-18 · 21-17

Result updated 20 min ago
```

---

### SEEN

Historical activity with no freshness badge.

Seen items appear below:

```text
──── ✓ You're all caught up ────
```

---

## What Counts as a Meaningful Update

These should make an activity fresh again:

- Score corrected
- Winner corrected
- Tournament status meaningfully changed
- Knockout stage determined
- Tournament champion corrected
- Result changed in a way that affects a milestone

These should **not** make an activity fresh again:

- Someone reacts
- Reaction count changes
- Formatting changes
- Internal metadata changes
- Background maintenance
- Non-user-visible database updates

---

# 6. Feed State Storage

Do not store a read/unread row for every activity item.

Store one feed state per club membership.

```prisma
model ActivityFeedState {
  id           String   @id @default(cuid())
  membershipId String   @unique

  lastSeenAt   DateTime?
  updatedAt    DateTime @updatedAt
}
```

An activity is new when:

```text
ActivityEvent.createdAt > ActivityFeedState.lastSeenAt
```

For meaningful changes to older activity:

```text
ActivityEvent.lastMeaningfulUpdateAt > ActivityFeedState.lastSeenAt
```

---

# 7. Activity Event Types

Keep the MVP event set small.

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

# 8. Match Result Cards

Match results are the core content of the feed.

A completed match creates or updates one activity event **when the result is saved**.

The result does not need to be entered during play.

---

## Singles Example

```text
🏸 MATCH RESULT

Alex
      21 - 17
Sam

Friday Night Singles · Quarterfinal

🔥 6   👏 4   😮 1   +
```

---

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

---

## Match Card Requirements

Show:

- Player or pair names
- Match result
- Game scores where available
- Tournament name
- Stage/round
- Highlight badges
- Reaction counts
- Activity timestamp
- Freshness state when relevant

### Interaction

- Tap player → Player profile
- Tap tournament → Tournament screen
- Tap card → Match details
- Tap reaction → React/change reaction

---

# 9. Emoji Reactions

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

## Rules

- One reaction per member per activity
- User can change reaction
- Tapping the same reaction again can remove it
- Show counts on the card
- Highlight the user's selected reaction
- Do not allow arbitrary emojis in MVP
- No negative/mocking reaction set in MVP
- Reactions do not affect freshness

---

# 10. Automatic Match Highlight Badges

Badges appear inside match cards.

They do **not** create separate feed posts.

Start with four.

## 🔥 Win Streak

Examples:

- 3 Win Streak
- 5 Win Streak

Suggested trigger:

- Streak is 3 or greater

---

## 🔄 Comeback

For best-of-3:

- Side loses Game 1
- Then wins the match

Example:

```text
16-21 · 21-17 · 21-19
🔄 Comeback
```

---

## 😮 Close Game

Possible examples:

- 21-19
- 22-20
- 23-21
- 30-29

Keep the exact rule configurable.

---

## 🏆 Final

Show when the match is a tournament final.

```text
🏆 Final
```

---

# 11. Tournament Feed Events

Only important tournament milestones should appear.

Do not create feed posts for every enrollment.

---

## Tournament Started

```text
🚀 Friday Night Doubles has started

8 players · 4 pairs
Group + Knockout

View tournament →
```

Trigger:

- A player/admin saves the tournament as `ACTIVE`

This does not need to happen at the exact physical start time.

---

## Knockout Stage Started

For Group + Knockout tournaments:

```text
🔥 Knockout stage is set

4 teams have advanced.

View bracket →
```

Trigger:

- Saved tournament/match data indicates the knockout stage has been determined

---

## Tournament Completed

Use a visually stronger card.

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

---

# 12. Player Milestones

Keep the milestone set intentionally small.

## Match Count

- First match
- 10 matches
- 25 matches
- 50 matches

## Win Streak

- 3 consecutive wins
- 5 consecutive wins

## Tournament

- First tournament win

Example:

```text
🎉 25 Matches Played

Alex has played their 25th Hit-a-Smash match.

👏 8   ❤️ 3
```

---

# 13. Doubles Partnership Milestones

Selected partnership milestones should appear in the feed.

## MVP Milestones

- 5 wins together
- 10 wins together
- 25 wins together
- 5 consecutive wins together

Example:

```text
🤝 10 Wins Together

Alex & Sam have reached
10 doubles wins as partners.

🔥 7   👏 11   ❤️ 3
```

No permanent Team entity is required.

Partnership stats can be derived from entrant membership history.

---

# 14. Mini Digest

When several activities have accumulated, show a compact digest.

Example:

```text
WHILE YOU WERE AWAY

🏸 12 match results added
🏆 Friday Doubles reached the semifinals
🔥 Sarah reached a 5-match winning streak
🤝 Alex & Sam reached 10 wins together

12 new updates
```

The digest should be rule-based for MVP.

No AI summarisation is required.

Useful digest categories:

- Match results
- Tournament stage changes
- Tournament completion
- Player milestones
- Partnership milestones

---

# 15. Grouping Noisy Updates

Players or admins may enter many results at once.

Home should summarize batches instead of showing every result.

Example:

```text
🏸 Friday Doubles

8 match results added

Latest:
Alex & Sam 21-18 Omar & Hassan

View results →
```

The dedicated Activity page may still show the individual match cards.

---

# 16. Delayed Data Entry

Hit-a-Smash should assume that badminton data may be entered later.

Examples:

- Score entered 30 minutes after the match
- Several results entered at the end of the night
- Score corrected the next day
- Tournament marked completed after everyone has left

The social layer should behave exactly the same once the data is saved.

Freshness means:

> **New or changed in Hit-a-Smash since the player last checked**

It does not mean:

> **Happening live right now**

No real-time infrastructure is required.

---

# 17. Database Changes

## ActivityEvent

```prisma
model ActivityEvent {
  id                     String       @id @default(cuid())
  clubId                 String
  type                   ActivityType

  matchId                String?
  tournamentId           String?
  membershipId           String?

  metadata               Json?
  dedupeKey              String       @unique

  createdAt              DateTime     @default(now())
  updatedAt              DateTime     @updatedAt
  lastMeaningfulUpdateAt DateTime?

  reactions              ActivityReaction[]

  @@index([clubId, createdAt])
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

## ActivityFeedState

```prisma
model ActivityFeedState {
  id           String   @id @default(cuid())
  membershipId String   @unique
  lastSeenAt   DateTime?
  updatedAt    DateTime @updatedAt
}
```

---

# 18. Match Record Timestamps

The social layer should track when match data was recorded or updated.

Suggested fields:

```prisma
createdAt        DateTime @default(now())
updatedAt        DateTime @updatedAt
resultRecordedAt DateTime?
```

`resultRecordedAt` means:

> When a completed result was first saved in Hit-a-Smash.

It does not mean the exact physical end time of the match.

When a completed result is saved:

1. Validate result
2. Save result
3. Set `resultRecordedAt` if first completed result
4. Determine winner
5. Upsert `MATCH_COMPLETED` activity event
6. Recalculate relevant milestones
7. Recalculate match badges

If the result is edited later:

- Update the existing activity event
- Keep existing reactions
- Set `lastMeaningfulUpdateAt` if the visible result changed
- Do not create a duplicate post

---

# 19. Event Generation

Feed events are generated from **saved domain updates**.

They are not generated from live gameplay.

Match example:

```text
recordOrUpdateMatchResult()
    ↓
validate + save result
    ↓
upsert MATCH_COMPLETED ActivityEvent
    ↓
recalculate badges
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

No WebSocket, live event bus, or point-by-point scoring dependency is required.

---

# 20. Duplicate Protection

Every generated event should have a deterministic `dedupeKey`.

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

For partnership keys:

- Sort member IDs first
- Then construct the key

This prevents duplicates if a save action is retried.

---

# 21. Suggested API Endpoints

## Activity Feed

```http
GET /api/clubs/:clubId/activity
```

Suggested query params:

```text
cursor
limit
freshOnly
```

---

## Activity Summary

Useful for Home:

```http
GET /api/clubs/:clubId/activity/summary
```

Possible response:

```json
{
  "newCount": 6,
  "matchResults": 4,
  "tournamentUpdates": 1,
  "milestones": 1,
  "hasFreshActivity": true
}
```

---

## Mark Activity Seen

```http
POST /api/clubs/:clubId/activity/seen
```

This updates:

```text
ActivityFeedState.lastSeenAt
```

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

```http
DELETE /api/activity/:activityId/reaction
```

---

# 22. Feed Response Shape

```ts
type ActivityFeedItem = {
  id: string
  type: ActivityType
  createdAt: string
  lastMeaningfulUpdateAt?: string

  freshness: "NEW" | "UPDATED" | "SEEN"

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

# 23. Frontend Components

Suggested structure:

```text
HomeScreen
  ActivityHomeSummary

ActivityScreen
  ActivityDigest
  ActivityFreshnessSummary
  ActivityFeed
    ActivityCard
      MatchActivityCard
      TournamentActivityCard
      PlayerMilestoneCard
      PartnershipMilestoneCard

  CaughtUpDivider

ReactionBar
ReactionPicker
PlayerAvatar
PlayerPair
ActivityBadge
FreshnessBadge
```

---

# 24. Feed Card Priority

Visual priority:

1. Player / pair / champion / milestone subject
2. Match result or main event
3. Scores
4. Highlight badges
5. Tournament context
6. Reactions
7. Timestamp
8. Freshness state

Match cards should visually dominate because matches are the main activity in Hit-a-Smash.

---

# 25. Pagination

Use cursor pagination.

Suggested ordering:

```text
createdAt DESC
id DESC
```

Suggested page size:

```text
20 items
```

Historical feed can load more when scrolling.

Fresh activity should always be clearly separated from history.

---

# 26. MVP Implementation Order

## Phase 1 — Data Foundation

- Add match record/update timestamps
- Add `ActivityEvent`
- Add `ActivityReaction`
- Add `ActivityFeedState`
- Add `lastMeaningfulUpdateAt`
- Add enums
- Add indexes
- Create activity service/helper

---

## Phase 2 — Match Feed

- Generate/upsert `MATCH_COMPLETED`
- Build activity query
- Build Activity screen
- Build MatchActivityCard
- Add navigation to match/tournament/player

This is the first usable version.

---

## Phase 3 — Freshness

- Track `lastSeenAt`
- Implement `NEW`
- Implement `UPDATED`
- Build `Since your last visit`
- Build `You're all caught up`
- Add Activity nav freshness dot
- Add Home activity summary
- Add rule-based digest
- Ensure reactions do not affect freshness

---

## Phase 4 — Reactions

- Reaction endpoint
- Reaction bar
- Reaction picker
- Optimistic UI
- One reaction per membership

---

## Phase 5 — Match Badges

Implement:

- Win streak
- Comeback
- Close game
- Final

---

## Phase 6 — Tournament Events

Implement:

- `TOURNAMENT_STARTED`
- `KNOCKOUT_STARTED`
- `TOURNAMENT_COMPLETED`

---

## Phase 7 — Player Milestones

Implement:

- First match
- 10 matches
- 25 matches
- 50 matches
- 3-win streak
- 5-win streak
- First tournament win

---

## Phase 8 — Partnership Milestones

Implement:

- 5 wins together
- 10 wins together
- 25 wins together
- 5 consecutive wins together

---

# 27. MVP Acceptance Criteria

## Feed

- User can open their club Activity page
- Feed is club-scoped
- Feed supports pagination
- Newest activity appears first
- Home shows a compact activity summary

## Freshness

- New activity appears under `NEW`
- Meaningful historical corrections can appear as `UPDATED`
- Reaction-only changes do not refresh an item
- `You're all caught up` clearly separates fresh activity from history
- Activity navigation shows a freshness dot when appropriate
- Delayed result entry works correctly

## Matches

- Saving a completed result creates exactly one activity event
- Editing that result updates the same activity event
- Singles render correctly
- Doubles render correctly
- Best-of-3 scores render correctly
- Tournament/stage information renders correctly

## Reactions

- User can react
- User can change reaction
- User can remove reaction
- Counts update correctly
- Only one reaction per member per activity is stored

## Match Badges

- Win streak works
- Comeback works
- Close game works
- Final works

## Tournament Activity

- Tournament started event works
- Knockout event works
- Tournament completed/champion event works

## Milestones

- Player milestones do not duplicate
- Partnership milestones do not duplicate
- Historical corrections can recalculate milestone logic

## Navigation

- Match card opens match details
- Tournament card opens tournament details
- Player tap opens player profile

---

# 28. Success Metrics

Useful MVP metrics:

- % of active club members opening Activity
- Activity visits per active user
- % of users returning when freshness dot is shown
- Reactions per completed match
- % of completed matches receiving a reaction
- Unique reacting members per week
- Most-used reaction
- Activity summary click-through from Home
- % of fresh sessions reaching `You're all caught up`

Do not overbuild analytics initially.

---

# 29. Explicitly Deferred

Possible V2 features:

- Comments
- Push notifications
- Mentions
- External match-card sharing
- Club announcements
- Photos
- Challenge/rematch button
- More achievements
- Activity filters
- Multi-club combined feed

Not needed yet:

- Followers
- Global social graph
- DMs
- Rivalry social events
- Point-by-point stories
- Live score-driven feed
- AI-generated activity summary

---

# 30. Final MVP Definition

The Hit-a-Smash social MVP is:

> **A club-based badminton activity feed generated from saved match, tournament, and milestone data, with lightweight emoji reactions and a freshness system that clearly shows what changed since the player last checked.**

The first release contains:

1. Match result cards
2. Emoji reactions
3. Four automatic match badges
4. Tournament start/knockout/champion events
5. Selected player milestones
6. Selected doubles partnership milestones
7. Separate club Activity page
8. Compact Home activity summary
9. `Since your last visit`
10. `NEW` and `UPDATED` states
11. `You're all caught up`
12. Rule-based mini digest
13. Activity freshness dot
14. Safe handling of delayed result entry
15. Safe handling of corrected results
16. Navigation into existing badminton data

No comments, manual posts, followers, DMs, rivalry posts, point-by-point social highlights, or real-time input requirements.

**The badminton data players record creates the social content.**
