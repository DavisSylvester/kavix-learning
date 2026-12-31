# Kavix Learning (mobile)

Flutter app (Riverpod, Dio, go_router) at feature parity with the web UI: topics, videos, server-backed
queue, in-app YouTube player, runs, stats, blocks, digest and subscriptions. Backend contract:
`docs/api-v2.md`. Not a Bun workspace (no `package.json`).

## Run

```bash
cd mobile
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3101
```

| dart-define | Default | Notes |
|-------------|---------|-------|
| `API_BASE_URL` | `http://10.0.2.2:3101` | API origin without `/v1`. `10.0.2.2` is the Android emulator alias for the host machine. On a physical device use the host LAN IP (and add it to the debug network security config) or an HTTPS URL. |
| `AUTH0_DOMAIN` | `auth-mgmt-it.us.auth0.com` | Public tenant domain. |
| `AUTH0_CLIENT_ID` | `gZ9YYmEUV7r0dIVc4NWJyFcytGky2s5O` | Native app, PKCE, **no client secret**. |
| `AUTH0_AUDIENCE` | `https://api.youtube-digest.local` | The Auth0 API identifier; backend verifies the JWT against it. |

Start the backend first (`bun run dev` in the repo root, port 3101). The Online/Offline chip in the app bars
reflects `GET /ready`.

## Build

```bash
flutter build apk --debug --dart-define=API_BASE_URL=http://10.0.2.2:3101
# -> build/app/outputs/flutter-apk/app-debug.apk
flutter build apk --release --dart-define=API_BASE_URL=https://your-api.example.com
# Cloud build with push notifications on (Firebase values + API_BASE_URL):
flutter build appbundle --release --dart-define-from-file=env/firebase.json
```

### Push notifications (Firebase)

- Firebase project `kavix-learning` (Google Cloud project of the same id, account dsylvesteriii@gmail.com),
  Android app `ai.dsylvester.kavixlearning` (app id `1:552458513503:android:d04a28005803a8987f3fea`). Created 2026-12-25.
- `env/firebase.json` (git-ignored) holds `API_BASE_URL`, `FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_SENDER_ID`,
  `FIREBASE_PROJECT_ID`. These are public client values; regenerate from the Firebase Management API
  (`projects/kavix-learning/androidApps/<appId>/config`) or the Firebase console. Without them push is off.
- Server: service account `fcm-sender@kavix-learning.iam.gserviceaccount.com` (role Firebase Cloud Messaging Admin);
  its key is only in AWS Secrets Manager `kavix-learning-app-prod` as `FCM_SERVICE_ACCOUNT_JSON`. Pushes go to the
  owner's devices (`OWNER_SUB`) when a topic gets new query suggestions.
- Status-bar icon `res/drawable/ic_stat_kavix.xml`, tint `@color/kavix_violet` (manifest meta-data).
- Verified 2026-12-25: a message sent with the server key reached the emulator (foreground and background).

Cleartext HTTP is allowed only in debug/profile builds and only for `10.0.2.2`, `localhost` and `127.0.0.1`
(`android/app/src/{debug,profile}/res/xml/network_security_config.xml`). Release builds are HTTPS-only
(`android/app/src/main/res/xml/network_security_config.xml`).

## Auth0 setup

- Application type **Native**, Authorization Code + PKCE, no secret. Custom scheme `kavixlearning`.
- `skip_non_verifiable_callback_uri_confirmation_prompt` is **on** for this app (set 2026-12-26). A custom-scheme
  callback is "non-verifiable", so without it Auth0 shows an "Authorize App" consent page on a user's first sign-in,
  and that Chrome tab stays open after the app has signed in.
- `MainActivity` must **not** set `android:taskAffinity=""` (the Flutter template adds it). Auth0's
  `AuthenticationActivity` is `singleTask` with the package affinity, so an empty affinity on `MainActivity` puts the
  sign-in browser in a second task: a separate recents card that can be left behind and, when reopened, starts another
  sign-in. Without it, sign-in runs in the app's own task and the browser closes on return (verified 2026-12-26).
- Allowed Callback and Logout URL:
  `kavixlearning://auth-mgmt-it.us.auth0.com/android/ai.dsylvester.kavixlearning/callback`
- `android/app/build.gradle.kts` sets `manifestPlaceholders` `auth0Domain` / `auth0Scheme`; `minSdk` is 36 (Android 16+, owner's choice 2026-12-25)
  (required by `auth0_flutter`).
- Scopes `openid profile email offline_access` so the credentials manager can refresh silently. The Dio
  interceptor attaches `Authorization: Bearer <access token>`; on a 401 it forces one refresh and replays the
  request, and if that fails the user is sent to the sign-in screen.
- iOS is not configured (builds run on the LAN Mac mini; add the iOS bundle id callback in Auth0 first).

## Player

Uses `youtube_player_iframe` (official IFrame Player API). One player instance is docked as a mini player above
the bottom navigation and expands to a full-screen `PlayerScreen` (landscape capable). Playback follows the
server queue and auto-advances on `ended`. Per YouTube terms there is no background/screen-off playback and no
ad removal; some videos disallow embedding, use "Open in YouTube" for those.

## Tests

```bash
flutter analyze
flutter test
```

Covers the auth interceptor (401 -> refresh once), queue reorder and auto-advance logic, video filter to query
mapping, model JSON parsing, run polling and the auth redirect. No network is used.

## Layout

`lib/core` (config, auth, API), `lib/features/<feature>/{models,providers,screens,widgets}`, `lib/shared`.
