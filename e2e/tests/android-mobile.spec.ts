import { test, expect } from '@playwright/test';
import { AndroidDevice } from '../android/device.mts';
import {
  directStage,
  launchApp,
  loadMobileCredentials,
  markFirstNoMatch,
  MIN_PLAYED_SECONDS,
  playFirstVideo,
  rateVideo,
  resetToSignedOut,
  signIn,
  verifyRatingPersisted,
} from '../android/flows.mts';

/**
 * Kavix Learning on Android, end to end against whatever API the installed build points at
 * (the release flow builds it with API_BASE_URL=https://kavixlearning.dsylvester.ai).
 *
 * Needs a running emulator or USB device (ANDROID_SERIAL, default emulator-5554) with the app
 * installed, and E2E_MOBILE_EMAIL / E2E_MOBILE_PASSWORD in the repo-root .env.e2e.local.
 * Run: npx playwright test android-mobile
 */
test.describe('Android app', () => {
  test.skip(!!process.env['CI'], 'needs an Android emulator or device');
  test.setTimeout(6 * 60 * 1000);

  test('sign in, play a video and rate it', async ({}, testInfo) => {
    const device: AndroidDevice = new AndroidDevice();
    const stage = directStage(device);
    const shot = async (name: string): Promise<void> => {
      await testInfo.attach(name, { body: device.screenshot(), contentType: 'image/png' });
    };

    try {
      await test.step('start signed out', async () => {
        await resetToSignedOut(device);
      });

      const signInButton = await test.step('launch the app', async () => launchApp(device));

      await test.step('sign in through Auth0', async () => {
        await signIn(device, stage, loadMobileCredentials(), signInButton);
        await shot('signed-in');
      });

      const played = await test.step('play a video', async () => {
        const video = await playFirstVideo(device, stage);
        expect(video.title.length).toBeGreaterThan(0);
        // The player's own clock moved: real playback, not just a "playing" state while buffering.
        expect(video.playedSeconds).toBeGreaterThanOrEqual(MIN_PLAYED_SECONDS);
        await shot('playing');
        return video;
      });

      await test.step('rate it (thumbs up with a reason)', async () => {
        const reason: string = await rateVideo(device, stage, played.title);
        expect(reason.length).toBeGreaterThan(0);
        await shot('rated');
      });

      await test.step('the rating is saved on the server', async () => {
        await verifyRatingPersisted(device, played.title);
        await shot('rating-after-restart');
      });

      await test.step("\"Doesn't match criteria\" hides a video", async () => {
        const hidden: string = await markFirstNoMatch(device, stage);
        expect(hidden.length).toBeGreaterThan(0);
        await shot('no-match');
      });
    } catch (err) {
      await shot('failure').catch(() => undefined);
      throw err;
    }
  });
});
