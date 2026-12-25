# AI-assisted search feedback — design

Status: design agreed with the owner, 2026-12-25. Nothing is built yet.

## Problem

A topic search today is: each active query pulls the 50 newest YouTube matches, simple rules cut them to a
shortlist of 12, the ranker (local AI server first, Claude only if it can't connect) scores them, and the top 6
go into the digest. A 1–5 star rating nudges a channel score and a category score. The rating's feedback text is
stored and never read. The `keyword` preference is read by the rules and never written.

So a dislike says "a bit less of this channel and category". It never says why, and it never changes what is
searched.

## Decisions (owner interview, 2026-12-24)

| Question | Decision |
|---|---|
| What the AI does with a dislike | All four: rerank future results, rewrite queries, refine and search now, explain the pattern |
| How you say why | Quick reason chips plus an optional note |
| Query changes | The AI proposes, the owner approves each change |
| Where the control lives | Mobile app, web Videos page, the in-app player |
| Scope of a reason | Depends on the reason: style and format reasons apply everywhere; content reasons apply to that topic only |
| Refine now | Automatic after each dislike, guarded by a per-topic debounce, a single page per search and a daily cap |
| Replacements | A "Better picks" section at the top of the topic |
| Strength | Mixed: "Not this channel" and "Already seen" hide outright; every other reason lowers the score |
| Likes | Count too: thumbs-up with "more like this" chips is positive evidence |
| Which AI | Scoring stays local-first; Claude writes query rewrites, taste profiles and pattern summaries |
| Suggestions reach you via | The topic panel in the app, a prompt after the Nth dislike, a weekly email; push notifications later |
| Whose taste | Per user. A change to a shared topic's queries still needs approval |
| Subscriptions | Rerank only: learned scoring and filters, no query rewrites or refine searches |

## Reason chips

| Chip | Group | Scope | Effect |
|---|---|---|---|
| Doesn't match criteria | Content | This topic | One tap on the tile or in the player (no sheet). Hides the video, lowers its channel in the topic, and runs the AI tune at once; the tuner works out what made it a mismatch, adds it to the avoids and may suggest a query exclusion or rewrite. Added 2026-12-25 |
| Off-topic | Content | This topic | Lowers the score; evidence for the topic profile and query rewrites |
| Too basic | Content | This topic | Lowers the score; profile gets "wants more advanced" |
| Too advanced | Content | This topic | Lowers the score; profile gets "wants more introductory" |
| Clickbait | Style | Everywhere | Lowers the score for title patterns and the channel |
| Too long | Style | Everywhere | Lowers the score as duration rises past the user's learned limit |
| Low quality | Style | Everywhere | Lowers the score for the channel |
| Shorts | Format | Everywhere | Lowers the score sharply for Shorts (they are already detected) |
| Livestream | Format | Everywhere | Lowers the score for live and premiere archives |
| Reaction/review | Format | Everywhere | Lowers the score; candidate `-reaction` / `-review` query exclusions |
| Not this channel | Hard | Topic or everywhere (asked) | Hides the channel |
| Already seen | Hard | Everywhere | Hides that video for this user |

Like chips (proposed): Great depth, Right level, Good channel, More like this.

## Data (MongoDB `youtube_digest`)

| Collection | One document is | Key fields |
|---|---|---|
| `feedback` (new) | One verdict by one user on one video | `userId`, `videoId`, `topicId` or null, `source` (topic, subscription), `verdict` (up or down), `reasons[]`, `note`, `surface` (mobile, web, player), `watchedSeconds`, `createdAt` |
| `taste_rules` (new) | One learned rule for one user | `userId`, `scope` (`global` or a topic id), `kind` (channel_block, seen, format, style, content), `key`, `weight`, `evidenceCount`, `updatedAt` |
| `topic_profiles` (new) | The AI-written taste for one user and topic | `userId`, `topicId`, `wants`, `avoids` (a few short lines each), `version`, `updatedAt` |
| `query_suggestions` (new) | One proposed change to a topic's queries | `topicId`, `userId`, `action` (add, replace, deactivate, add_exclusion), `before`, `after`, `rationale`, `evidenceVideoIds[]`, `status` (pending, accepted, rejected), timestamps |
| `better_picks` (new) | One refined result shown to a user | `userId`, `topicId`, `videoId`, `refineId`, `becauseOfVideoId`, `score`, `createdAt`, `dismissedAt` |
| `quota_ledger` (new) | YouTube API units used on one Pacific-time day | `_id` = date, `used`, `refines`, `reservedForRuns` |
| `ratings` (existing) | Kept for history; see the open question on stars | |

## Flows

### 1. A dislike or a like

1. The client sends `POST /api/feedback` with the verdict, chips and note.
2. The API saves the `feedback` row, then applies the hard rules (hide the channel or the video) at once and
   updates the soft `taste_rules` weights in the scope each reason has.
3. For a dislike on a topic video, it schedules a refine for that user and topic, debounced: dislikes in the same
   topic within 2 minutes merge into one refine.
4. It counts the dislikes since the topic's last review. At N (proposed 3), the response tells the client to
   offer "Want me to tune this topic?"

### 2. Refine and search now (topic videos only)

1. **Quota check.** The ledger is reset at midnight Pacific time, when YouTube resets the quota. A refine runs only
   if `used + 100 <= 10,000 - reservedForRuns` and today's refine count is under the cap (proposed 30). The
   reserve is the daily runs' need: active queries × 200. When the check fails, the refine is skipped and the
   dislike still reranks.
2. **Claude writes the refinement.** Input: the topic's queries, the user's topic profile, recent liked titles, and
   disliked titles with their reasons. Output, as a structured reply:
   - one refined query for this search;
   - an updated topic profile (`wants` and `avoids`);
   - zero or more query suggestions, each with a rationale.
3. **Search.** One page (25 results, 100 units) of the refined query, inside the topic's date window.
4. **Rank.** Hard rules filter first, then the rule score with taste penalties, then the local-first ranker with
   the topic profile in the prompt.
5. **Store.** The top 5 new videos (none the user has seen or judged) go into `better_picks`.

### 3. Reranking everywhere

- **Rules score.** It adds the user's taste weights for channel, format, style and duration, in the scope that
  applies.
- **Ranker prompt.** The system prompt stays byte-stable, so caching still works. The user prompt gains a
  "This user's taste for this topic" block, taken from `topic_profiles`, plus the global style lines.
- **Hard rules.** They remove videos before the shortlist, so the 12 shortlist slots aren't spent on them.
- **Subscriptions.** They get the global rules and channel blocks. They have no topic profile and no refine.
- **Per user.** A topic run is shared today. With per-user taste, the stored scores stay shared, and each user's
  view and digest re-sort by their own taste when they are read. That keeps one YouTube search per topic, not one
  per user.

### 4. Suggestions and patterns

- **Topic panel.** It shows the profile in plain words ("You want production builds; you skip beginner
  overviews"), the pending query diffs with Accept and Reject, and the recent Better picks.
- **After N dislikes.** The prompt opens the panel.
- **Weekly email.** A scheduled job (proposed Sunday 8:00 AM CST) gathers each user's pending suggestions and
  patterns across topics and sends them through the existing notifier.
- **Push.** A later phase; it needs Firebase Cloud Messaging.

## Phases

| Phase | Delivers | Proves it works |
|---|---|---|
| 1. Feedback capture | `feedback` and `taste_rules`; chips UI on mobile, web and the player; hard rules; taste in the rules score | Disliking with "Not this channel" hides the channel at once; e2e test on web and mobile |
| 2. Taste profile and rerank | Claude writes `topic_profiles`; the ranker prompt uses them; per-user re-sort | A seeded set of dislikes moves the expected videos down in a test run |
| 3. Refine and Better picks | Debounced refine, quota ledger and guard, the Better picks section | Quota math unit tests; a refine adds picks; a run of dislikes merges into one search |
| 4. Suggestions | `query_suggestions`, the panel with approve and reject, the after-N prompt | Accepting a diff changes the topic's queries; rejecting leaves them alone |
| 5. Weekly email | Scheduled summary through the notifier | Email received from a test schedule |
| 6. Push (later) | FCM for suggestions | — |

## Settled follow-ups (2026-12-25)

| Question | Decision |
|---|---|
| Stars | Thumbs replace stars everywhere. Old ratings convert: 4–5 becomes a like, 1–2 a dislike, 3 nothing |
| Tuning (stored as settings) | Tune prompt after 3 dislikes; at most 30 auto-refines a day (3,000 units); 5 Better picks per refine |
| Player | A thumbs button is always on the player; leaving before 30% watched asks "What was off?" with the chips |
| Shared topics | Queries stay shared. Only the topic's owner accepts changes; other users' feedback feeds the owner's suggestions |
