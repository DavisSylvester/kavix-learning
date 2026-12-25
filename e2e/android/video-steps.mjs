// playwright-video scenes: Kavix Learning on Android (sign in, play a video, rate it), filmed through
// the screen mirror in mirror.mts. Run from e2e/:
//   node ~/.claude/skills/playwright-video/recorder.mjs --steps ./android/video-steps.mjs --no-audio
import { AndroidDevice, byLabel } from './device.mts';
import { launchApp, loadMobileCredentials, markFirstNoMatch, playFirstVideo, playerSeconds, rateVideo, resetToSignedOut, signIn } from './flows.mts';
import { startMirror } from './mirror.mts';
import { mirrorStage } from './mirror-stage.mts';

export const name = 'Kavix Learning Android';
export const title = 'Kavix Learning on Android';
export const subtitle = 'Sign in, play a video, rate it, and tell the AI what does not fit, on the live cloud service.';

const device = new AndroidDevice();
const creds = loadMobileCredentials();
let mirror = null;
let stage = null;
let signInButton = null;
let played = null;

async function ensureMirror(page) {
  if (!mirror) {
    mirror = await startMirror(device, {
      title: 'Kavix Learning',
      subtitle: 'The Android app on an emulator, talking to kavixlearning.dsylvester.ai.',
    });
  }
  if (page.url() !== mirror.url) await page.goto(mirror.url);
  stage = stage ?? (await mirrorStage(page, device));
}

/** Closes the mirror when a scene fails; otherwise its capture keeps the recorder process alive. */
function guarded(run) {
  return async (page) => {
    try {
      await run(page);
    } catch (err) {
      await mirror?.close().catch(() => undefined);
      mirror = null;
      throw err;
    }
  };
}

export const scenes = [
  {
    caption: 'Sign in',
    detail: 'The app is invite-only. The test account signs in through Auth0 in a secure browser tab.',
    run: guarded(async (page) => {
      await ensureMirror(page);
      await resetToSignedOut(device);
      signInButton = await launchApp(device);
      await signIn(device, stage, creds, signInButton);
      await stage.show(await device.waitFor(byLabel(/^Topics\nTab 1 of/), 'the Topics tab'), 'Signed in: these are the topics the app searches every day');
    }),
  },
  {
    caption: 'Play a video',
    detail: 'The Videos tab lists the best new videos from your topics. Tap one and it plays inside the app.',
    run: guarded(async (page) => {
      await ensureMirror(page);
      played = await playFirstVideo(device, stage);
      const player = await device.waitFor(byLabel('Youtube Player'), 'the video player');
      await stage.show(player, 'Playing in the app');
      const clock = await device.waitFor(
        (n) => n.desc.split('\n').some((line) => /^\d+:\d\d \/ \d+:\d\d$/.test(line.trim())),
        'the play clock',
      );
      await stage.show(clock, `Really playing: the clock has passed ${playerSeconds(device.dump())} seconds`);
    }),
  },
  {
    caption: 'Rate it',
    detail: 'Thumbs up and one reason. Kavix Learning uses ratings like this to tune what it finds for you.',
    run: guarded(async (page) => {
      await ensureMirror(page);
      await rateVideo(device, stage, played.title);
      const thanks = device.find(byLabel(/Thanks, more like this/));
      const like = thanks ?? (await device.waitFor(byLabel(/^Like \(tap to undo\)$/), 'the saved Like'));
      await stage.show(like, 'Saved: the app thanks you, and the rating is stored on the server');
    }),
  },
  {
    caption: "Doesn't match criteria",
    detail: 'One tap hides a video that does not fit the topic. The AI works out why, so it stops picking videos like it.',
    run: guarded(async (page) => {
      await ensureMirror(page);
      // Back closes the expanded player (the app's PopScope collapses it), back to the list.
      const minimize = device.find(byLabel('Minimize'));
      if (minimize) await stage.show(minimize, 'Close the player');
      device.pressKey('BACK');
      await device.waitFor((n) => /^Videos\nTab 2 of/.test(n.desc), 'the video list');
      await markFirstNoMatch(device, stage);
      const msg = device.find(byLabel(/doesn't match\. The AI will steer away/));
      if (msg) await stage.show(msg, 'Hidden, and the AI is learning what to avoid');
      await mirror.close();
      mirror = null;
    }),
  },
];
