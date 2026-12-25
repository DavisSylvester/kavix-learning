# Android app: e2e test and recorded walkthrough

The Android app (Flutter) is tested end to end on an emulator or USB device. There is no Flutter
integration test: the test drives the installed app over `adb`, finding elements through Android's
UiAutomator accessibility tree. Flutter publishes its semantics there (button text, tooltips,
labels), and Chrome publishes the Auth0 page's fields, so the same code signs in through the real
Auth0 custom tab.

## What it covers

`e2e/tests/android-mobile.spec.ts` (Playwright test runner, no browser page):

1. Starts signed out: clears the app's data and signs Chrome out of Auth0.
2. Signs in with the `E2E_MOBILE_*` test account through Auth0 Universal Login.
3. Opens the Videos tab and picks the first full-length video this account has not rated. It waits
   until the player's own clock (`0:05 / 8:22` under the title) has passed 5 seconds, which means the
   video really played. It presses YouTube's play button if the clock stops moving, and tries the next
   video if one never starts.
4. Taps **Like**, picks a reason, then taps **Save**, and waits for the thanks message or the
   video's thumbs-up.
5. Restarts the app and checks that the video comes back from the API with the thumbs-up set, which
   proves the server saved the rating. It scrolls to find the video.
6. Taps **Doesn't match criteria** (⊘) on another unrated video and checks that the video leaves the
   list.

## Run it

```bash
# Build the app against the cloud API, then install it on the running emulator.
cd mobile && flutter build apk --debug --dart-define=API_BASE_URL=https://kavixlearning.dsylvester.ai
adb -s emulator-5554 install -r build/app/outputs/flutter-apk/app-debug.apk

# Run the test (ANDROID_SERIAL picks another device).
cd e2e && npx playwright test android-mobile
```

The test needs `E2E_MOBILE_EMAIL` and `E2E_MOBILE_PASSWORD` in the repo-root `.env.e2e.local`
(git-ignored). It is skipped in CI, because CI has no emulator.

## Recorded walkthrough (playwright-video)

Playwright can only film a browser page. So `e2e/android/mirror.mts` streams the phone's screen
into a local page:
- `adb screenrecord` (H.264) is converted by ffmpeg into MJPEG;
- a screenshot fills in whenever the screen is still.

For each step, `mirror-stage.mts` places an invisible control over the element on the mirrored
screen. Playwright clicks that control, so the recording shows its cursor and caption on the right
spot, and the click is passed on to the device.

```bash
cd e2e && node ~/.claude/skills/playwright-video/recorder.mjs --steps ./android/video-steps.mjs --name "Kavix Learning Android" --no-audio
```

The output goes to `e2e/ai/video-results/` (git-ignored, because the files are large).

## Files

- `e2e/android/device.mts`: the adb and UiAutomator driver (dump, find, tap, type, keyboard).
- `e2e/android/flows.mts`: sign in, play and rate, shared by the test and the video.
- `e2e/android/mirror.mts`, `mirror-stage.mts`, `video-steps.mjs`: the recorded walkthrough.
- `e2e/android/probe.mts`: a dev aid that prints the labelled elements on the current screen.

## Traps

- **"Pause" does not prove playback.** The app counts buffering as playing, and YouTube can wait for a
  tap before it starts (autoplay blocked). Only the clock moving proves the video is playing.
- **Use an emulator nobody else is driving.** Other sessions use `emulator-5554` (Pixel_9_API_36) and
  `emulator-5580`. On 2026-12-25 the run used its own `Pixel_API_36` on port 5570
  (`emulator -avd Pixel_API_36 -port 5570 -memory 4096`, with `ANDROID_HOME` and `ANDROID_SDK_ROOT`
  set to the C: SDK). Two SDKs on this PC (C: and `D:\Android\Sdk`) give two adb versions, and the
  emulator probing with both left a `Pixel_10` start offline ("adb protocol fault").
- **A failed recording must close the mirror.** Otherwise its capture loop keeps the recorder process
  alive and loads the emulator. A leftover from a failed take ran for an hour and slowed the emulator
  until videos would not load. `video-steps.mjs` closes the mirror when any scene fails.

- **Hide the keyboard before tapping Continue on Auth0.** The keyboard covers the button. Chrome
  still reports the button's position, so the tap lands on the keyboard.
- **Chrome adds the Auth0 page's fields to the tree only after a moment.** Wait for `username`;
  don't expect it in the first dump.
- **The thanks message lasts about 4 seconds.** Treat the video's "More like this (tap to undo)"
  thumbs as the lasting proof of a saved rating.
- **Pick an unrated video.** A video rated in an earlier run already shows the thumbs-up, so it
  proves nothing.
- **ffmpeg flags.** `-fflags nobuffer -probesize 32 -analyzeduration 0` stop ffmpeg decoding
  screenrecord's stream at all. screenrecord only sends a frame when the screen changes, and ffmpeg
  holds each frame until the next one starts. The mirror ends each frame by adding an access unit
  delimiter after each burst of data.
