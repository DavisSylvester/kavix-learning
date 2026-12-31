# User invites and per-user feeds

Added 2026-12-30. The owner invites people from the web app's **Manage > Users** tab. Each person gets their own
feed. Before this change, everyone who could sign in saw the owner's topics, digest and settings.

## What each user owns

| Data | Owner field | Notes |
|---|---|---|
| Topics and their queries | `topics.ownerId` | Private. Another user's topic id reads as 404. |
| Runs and run videos | `runs.ownerId`, `runVideos.ownerId` | A topic run belongs to the topic's owner. A subscription run belongs to the user whose subscriptions it read. |
| Videos list, categories, stats | (from `runVideos`) | A user sees only videos their own runs found. The video catalog (`videos`) is shared, so two users who find the same video share its title and category. |
| Digest | (from runs) | Built from the caller's own runs, blocks and taste. |
| Blocks | `blocks.userId` | |
| Learned preferences | `preferences.userId` | |
| Category and Short corrections | `overrides.userId` | They teach only that user's subscription runs. |
| YouTube connection | `oauthTokens._id = youtube:<userId>` | Each user connects their own account. The OAuth `state` carries the user and is signed. |
| Feedback, taste, profiles, Better picks, queue, devices | `userId` | These were already per user. |
| Query suggestions | (via topic) | Only the topic's owner sees them and decides. |

- **The daily job** runs every user's active topics, then a subscription run for each user who connected YouTube.
- **Email and Telegram** are set up for the owner, so only the owner's digests go out that way. Other users read
  their digest in the app. Tuning-suggestion pushes go to the topic's owner.
- **`OWNER_SUB`** is the admin's Auth0 subject. More subjects can follow, comma-separated: the owner's other
  sign-ins, such as a second Google account. Those all map to the first subject, so they share the owner's feed and
  can manage users. When `OWNER_SUB` is empty (development), everyone is admin.

## Who can sign in

1. **Auth0 decides who can sign in.** This is the post-login Action `youtube-digest-allowlist`
   (`infra/auth0/actions/youtube-digest-allowlist.js`):
   - Users of the database connection `youtube-digest-users` are always let in. Sign-up is disabled there, so only
     the owner can create these users, from the Users tab.
   - Google users need a verified email that is either in the `ALLOWED_EMAILS` secret (the owner's own addresses,
     so the owner is never locked out) or invited in the app. To check an invite, the Action calls
     `POST /v1/access/check` with the `x-access-check-secret` header. If the app does not answer, the user is not
     let in.
2. **The API refuses revoked users at once.** It checks every token against the invite list, so a revoke takes
   effect immediately, not when the token expires (`src/services/access.service.mts`). Each server instance caches an
   invite for up to 60 seconds; the instance that made the revoke applies it immediately.
3. **Revoking also blocks the person's Auth0 users** (Management API `PATCH /api/v2/users/:id { blocked: true }`).
   Inviting them again unblocks them. Their feed is kept while they are revoked.

### People refused at sign-in

The Action asks `POST /v1/access/check` about every Google sign-in it is about to refuse. A `false` answer is
recorded in `access_requests` with the attempt count and time. The Users tab lists these under **Tried to sign in**.
**Let them in** invites the person with Google; **Dismiss** hides them until they try again. Inviting an email
removes its request. Addresses in `ALLOWED_EMAILS` never reach the check, and neither do unverified emails.

### Invite methods

- **Google:** only the email is stored. The person signs in with Google at the app URL or in the Android app.
- **Email and password:** the server creates the user in `youtube-digest-users` and returns a one-time
  **set-password link** (an Auth0 password-change ticket, valid 7 days). The owner sends it to the person, who sets
  a password and lands on `/login`. The Users tab can make a new link if the first one expires.
  This method needs the Management API client. Without it the option is greyed out, and the API answers 503.

## Configuration

| Setting | Where | Purpose |
|---|---|---|
| `OWNER_SUB` | app secret | Admin subject, followed by the owner's other sign-ins, comma-separated |
| `AUTH0_MGMT_CLIENT_ID`, `AUTH0_MGMT_CLIENT_SECRET` | app secret | Confidential M2M client for the Auth0 Management API, server only. Scopes: `read:users`, `create:users`, `update:users`, `create:user_tickets` |
| `AUTH0_DB_CONNECTION` | env (default `youtube-digest-users`) | Connection that password invites are created in |
| `ACCESS_CHECK_SECRET` | app secret, plus Action secret | Shared secret for `POST /v1/access/check`. Empty means the route is off |
| `ACCESS_CHECK_URL` | Action secret | `https://kavixlearning.dsylvester.ai/v1/access/check` |

The M2M client secret never reaches a browser or phone. The SPA and the Android app stay public PKCE clients with
no secret.

## Rollout (production)

Steps marked **owner** change Auth0, AWS or Atlas, so the owner approves each one before it runs.

1. **owner: Auth0.** On tenant `auth-mgmt-it`, create a Machine-to-Machine application such as
   `kavix-learning-invites`. Authorize it for the Auth0 Management API with the four scopes above. Record its client
   id in the Auth0 vault (`tenant-auth-mgmt-it.md`); never record the secret.
2. Generate `ACCESS_CHECK_SECRET`, for example with `openssl rand -base64 32`.
3. **owner: AWS secret.** Read the secret `youtube-digest-app-prod` first, then merge in `AUTH0_MGMT_CLIENT_ID`,
   `AUTH0_MGMT_CLIENT_SECRET` and `ACCESS_CHECK_SECRET`. Merging keeps `RATING_LINK_SECRET` and the other keys
   unchanged. Optionally append the owner's other Auth0 subjects to `OWNER_SUB`.
4. **owner: Atlas.** Run `bun run migrate:owners` against Atlas. Without `--apply` it only counts the documents that
   would change. Then run `bun run migrate:owners --apply`. This gives the owner every existing topic, run, block,
   preference and correction, copies the YouTube token to `youtube:<owner>`, and swaps the shared unique indexes for
   per-user ones. Running it twice changes nothing.
5. **owner: Deploy.** Run `cd ui && npx ng build`, then `cd infra/aws && npx cdk deploy --profile dsylvesteriii`.
6. Run `bun run migrate:owners --apply` once more. This catches anything the old code wrote between steps 4 and 5.
7. **owner: Auth0 Action.** Paste the new code from `infra/auth0/actions/youtube-digest-allowlist.js`, add the
   secrets `ACCESS_CHECK_URL` and `ACCESS_CHECK_SECRET`, and deploy the Action.
8. Test it: invite a Google address, sign in with it, and check the feed is empty. Revoke it and check the next API
   call is refused.
9. Once the new version is confirmed, run `bun run migrate:owners --apply --drop-legacy-token` to delete the old
   shared `youtube` token.

The Android app needs no change: it already sends the user's token, and the API filters everything by it.

## Tests

- `src/__tests__/users.test.mts`: per-user isolation (topics, runs, videos, digest, blocks, stats, edits),
  the daily job, owner aliases, and the invite API (Google and password, duplicates, 503 without Auth0, revoke and
  restore, last-seen time). Also covers the shared-secret access check.
- `src/__tests__/migrate-owners.test.mts`: runs the real migration script against legacy-shaped data.
- `ui/src/app/services/invite-logic.test.ts`: the Users tab's helpers.
- `e2e/tests/manage-users.spec.ts`: invite, duplicate, revoke and restore in the browser. It skips unless the
  signed-in account is the admin.

## Rollout log

Rolled out to production on 2026-12-30, between about 11:45 PM and midnight CST:
- **Auth0:** M2M `kavix-learning-invites` (`2FhQ1sptPxHJ6hewEHuqHmtNtoVLeLGh`) with grant `cgr_gtd9dHpFOyQUeSMO`.
  Action `youtube-digest-allowlist` deployed as version 2.
- **AWS secret `kavix-learning-app-prod`:** added `AUTH0_MGMT_CLIENT_ID`, `AUTH0_MGMT_CLIENT_SECRET` and
  `ACCESS_CHECK_SECRET`. `OWNER_SUB` now lists both owner Google subjects. The other 10 keys are unchanged.
- **Atlas `youtube_digest`:** assigned 5 topics, 97 runs, 4,555 run videos, 2 blocks, 24 preferences and
  6 corrections to the owner. Copied the YouTube token, then deleted the legacy one.
- **CDK deploy:** changed only the two Lambda images and the web files.
- **Checks:** `/health` and `/ready` OK, and `/v1/access/check` answers. The cloud e2e user signs in and every page
  loads. The owner's portal shows the Users tab with password invites enabled, and their feed is intact.

**Trap: never add keys to `APP_SECRET_KEYS` in `app-stack.ts`.** Changing the secret's template makes CloudFormation
generate a new secret value, which wipes every key.
