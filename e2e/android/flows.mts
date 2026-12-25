/**
 * The Kavix Learning Android flows (sign in, play a video, rate it), shared by the e2e spec and the
 * recorded video. Every tap and every typed value goes through a `Stage`, so the video can show a
 * cursor and a caption for each one while the spec just does it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { AndroidDevice, byLabel, byResourceId, isEditText, type NodeMatcher, type UiNode } from './device.mts';

export const APP_PACKAGE = 'ai.dsylvester.kavixlearning';
export const AUTH0_DOMAIN = 'auth-mgmt-it.us.auth0.com';

export interface MobileCredentials {
  email: string;
  password: string;
  userId: string;
}

/** What the flow does to the device; the spec taps directly, the video stages each action first. */
export interface Stage {
  tap(node: UiNode, caption: string): Promise<void>;
  type(node: UiNode, text: string, caption: string): Promise<void>;
  note(caption: string): Promise<void>;
}

export function directStage(device: AndroidDevice): Stage {
  return {
    tap: async (node: UiNode): Promise<void> => device.tap(node),
    type: async (node: UiNode, text: string): Promise<void> => {
      device.tap(node);
      await sleep(400);
      device.typeText(text);
    },
    note: async (): Promise<void> => undefined,
  };
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Reads the E2E_MOBILE_* test account from the repo-root .env.e2e.local. Values are never printed. */
export function loadMobileCredentials(): MobileCredentials {
  // Found by walking up from the working directory (e2e/ or the repo root); no import.meta, so
  // Playwright's CommonJS transform can load this file too.
  let dir: string = process.cwd();
  let file: string = resolve(dir, '.env.e2e.local');
  while (!existsSync(file) && dirname(dir) !== dir) {
    dir = dirname(dir);
    file = resolve(dir, '.env.e2e.local');
  }
  const values: Map<string, string> = new Map();
  if (existsSync(file)) {
    for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line: string = raw.trim();
      if (!line || line.startsWith('#')) continue;
      const eq: number = line.indexOf('=');
      if (eq < 1) continue;
      let value: string = line.slice(eq + 1).trim();
      if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
      values.set(line.slice(0, eq).trim(), value);
    }
  }
  const get = (k: string): string => process.env[k] ?? values.get(k) ?? '';
  const creds: MobileCredentials = { email: get('E2E_MOBILE_EMAIL'), password: get('E2E_MOBILE_PASSWORD'), userId: get('E2E_MOBILE_USER_ID') };
  if (!creds.email || !creds.password) throw new Error('E2E_MOBILE_EMAIL / E2E_MOBILE_PASSWORD missing from .env.e2e.local');
  return creds;
}

/** Signed out of Auth0 in Chrome and the app's data cleared, so the run starts at the sign-in screen. */
export async function resetToSignedOut(device: AndroidDevice): Promise<void> {
  device.shell(`am force-stop ${APP_PACKAGE}`);
  device.shell(`pm clear ${APP_PACKAGE}`);
  device.shell(`am start -a android.intent.action.VIEW -d https://${AUTH0_DOMAIN}/v2/logout com.android.chrome`);
  // Wait for Auth0's "OK"; a fresh Chrome may first show a prompt (notifications), which is declined.
  const deadline: number = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const nodes: UiNode[] = device.dump();
    const decline: UiNode | undefined = nodes.find((n) => n.packageName === 'com.android.chrome' && /^(No thanks|No, thanks)$/i.test(n.text || n.desc));
    if (decline) device.tap(decline);
    if (nodes.some((n) => n.packageName === 'com.android.chrome' && (n.text === 'OK' || n.desc === 'OK'))) break;
    await sleep(800);
  }
  device.shell('am force-stop com.android.chrome');
}

export async function launchApp(device: AndroidDevice): Promise<UiNode> {
  device.shell(`monkey -p ${APP_PACKAGE} -c android.intent.category.LAUNCHER 1`);
  return device.waitFor(byLabel('Sign in'), 'the Sign in button', 45_000);
}

/** The bottom navigation only exists once signed in. */
const isVideosTab: NodeMatcher = (n: UiNode): boolean => n.packageName === APP_PACKAGE && /^Videos\nTab 2 of/.test(n.desc);

/**
 * A full-length video card: one labelled node whose label is the title, then "channel - date", then
 * "Short" / "Sub" lines when they apply. The date line tells it apart from topic cards and the player.
 */
const isAnyVideoCard: NodeMatcher = (n: UiNode): boolean => {
  if (n.packageName !== APP_PACKAGE) return false;
  const lines: string[] = n.desc.split('\n');
  return lines.length >= 2 && /\b[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(lines[1] ?? '') && n.bounds.y2 - n.bounds.y1 > 200;
};

const isVideoTile: NodeMatcher = (n: UiNode): boolean => isAnyVideoCard(n) && !n.desc.split('\n').includes('Short');

/** Signs in through Auth0 Universal Login in the Chrome custom tab and waits for the video list. */
export async function signIn(device: AndroidDevice, stage: Stage, creds: MobileCredentials, signInButton: UiNode): Promise<void> {
  await stage.tap(signInButton, 'Tap Sign in: the app opens Auth0 in a secure browser tab');

  // Normally the login form; if Chrome still holds an Auth0 session it goes straight to consent.
  const first = await device.waitForAny(
    {
      form: byResourceId('username'),
      consent: (n: UiNode): boolean => byLabel(/^accept$/i)(n) && n.className === 'android.widget.Button',
    },
    45_000,
  );
  if (first.key === 'consent') {
    await stage.tap(first.node, 'Already signed in to Auth0: accept the consent screen');
    await device.waitFor(isVideosTab, 'the signed-in app', 60_000);
    return;
  }
  const username: UiNode = first.node;
  await stage.type(username, creds.email, 'Type the test account email');

  const passwordNode: UiNode | undefined = device.find(byResourceId('password'));
  if (!passwordNode) {
    // Identifier-first prompt: Continue, then the password page.
    await device.hideKeyboard();
    await stage.tap(await device.waitFor(byLabel('Continue'), 'Continue'), 'Continue');
  }
  const password: UiNode = await device.waitFor((n) => byResourceId('password')(n) && isEditText(n), 'the Auth0 password field');
  await stage.type(password, creds.password, 'Type the password (hidden)');

  await device.hideKeyboard();
  const submit: UiNode = await device.waitFor((n) => byLabel('Continue')(n) && n.className === 'android.widget.Button', 'Continue');
  await stage.tap(submit, 'Continue: Auth0 checks the account and returns to the app');

  // Back in the app (or an Auth0 consent screen first).
  const deadline: number = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const nodes: UiNode[] = device.dump();
    // Push is on: Android asks once for notification permission after sign-in. Allow it (test device).
    const allow: UiNode | undefined = nodes.find((n) => n.resourceId.endsWith('permission_allow_button'));
    if (allow) await stage.tap(allow, 'Allow notifications (new-suggestion pushes)');
    if (nodes.some(isVideosTab)) return;
    const accept: UiNode | undefined = nodes.find((n) => byLabel(/^accept$/i)(n) && n.className === 'android.widget.Button');
    if (accept) await stage.tap(accept, 'Accept the consent screen');
    const err: UiNode | undefined = nodes.find((n) => n.packageName === APP_PACKAGE && /denied|error|invite-only/i.test(n.desc + n.text) && !/Kavix Learning is invite-only/.test(n.desc));
    if (err) throw new Error(`Sign-in failed: ${err.desc || err.text}`);
    await sleep(800);
  }
  throw new Error('Timed out waiting for the video list after sign-in');
}

/** The card's own feedback buttons are on screen (bounds are clipped to the screen, so a card cut off at the bottom has none). */
function hasVisibleCapsule(nodes: UiNode[], tile: UiNode): boolean {
  return nodes.some((n) => /^More like this/.test(n.desc) && n.bounds.y1 >= tile.bounds.y1 && n.bounds.y2 <= tile.bounds.y2);
}

function isRatedIn(nodes: UiNode[], tile: UiNode): boolean {
  return nodes.some((n) => /\(tap to undo\)$/.test(n.desc) && n.bounds.y1 >= tile.bounds.y1 && n.bounds.y2 <= tile.bounds.y2);
}

/** Full-length videos this account has not rated yet, top to bottom, scrolling down if needed. */
async function findUnratedTile(device: AndroidDevice, skip: Set<string>): Promise<UiNode> {
  await device.waitFor(isAnyVideoCard, 'a video in the list', 30_000);
  const { width, height } = device.screenSize();
  for (let page = 0; page < 14; page++) {
    const nodes: UiNode[] = device.dump();
    // Full-length first; after six screens without one, an unrated Short will do.
    const match: NodeMatcher = page < 6 ? isVideoTile : isAnyVideoCard;
    const tile: UiNode | undefined = nodes.find(
      (n) => match(n) && n.bounds.y2 < height * 0.9 && hasVisibleCapsule(nodes, n) && !isRatedIn(nodes, n) && !skip.has(n.desc.split('\n')[0] ?? ''),
    );
    if (tile) return tile;
    console.error(`[android] page ${page}: ${nodes.length} nodes, ${nodes.filter(isVideoTile).length} full-length tiles, none unrated`);
    device.shell(`input swipe ${width / 2} ${Math.round(height * 0.75)} ${width / 2} ${Math.round(height * 0.35)} 400`);
    await sleep(1200);
  }
  throw new Error('No unrated full-length video found in the first pages of the list');
}

export interface PlayedVideo {
  title: string;
  /** Seconds the player had counted when the check passed. */
  playedSeconds: number;
}

/** The player's elapsed-time label (`0:12 / 2:17`, also merged into a larger label), in seconds; -1 if absent. */
export function playerSeconds(nodes: UiNode[]): number {
  for (const n of nodes) {
    if (n.packageName !== APP_PACKAGE) continue;
    for (const line of `${n.desc}\n${n.text}`.split('\n')) {
      const m: RegExpMatchArray | null = line.trim().match(/^(\d+):(\d\d) \/ \d+:\d\d$/);
      if (m) return Number(m[1]) * 60 + Number(m[2]);
    }
  }
  return -1;
}

export const MIN_PLAYED_SECONDS = 5;

/**
 * Opens the first unrated video and waits until it has really played MIN_PLAYED_SECONDS (the
 * player's clock moves; "Pause" alone also shows while it is still buffering). A video that will
 * not start in time is closed and the next unrated one is tried, up to three.
 */
export async function playFirstVideo(device: AndroidDevice, stage: Stage): Promise<PlayedVideo> {
  await stage.tap(await device.waitFor(isVideosTab, 'the Videos tab'), 'Open the Videos tab: the ranked videos from your topics');
  const tried: Set<string> = new Set();
  for (let attempt = 0; attempt < 3; attempt++) {
    const tile: UiNode = await findUnratedTile(device, tried);
    const title: string = tile.desc.split('\n')[0] ?? '';
    tried.add(title);
    console.error(`[android] attempt ${attempt + 1}: opening "${title}"`);
    await stage.tap(tile, `Open "${title}"`);
    await device.waitFor(byLabel(/^Like( \(tap to undo\))?$/), 'the player', 30_000);

    // YouTube may wait for a tap before it starts (autoplay blocked); the app's button still reads
    // "Pause" then, because it counts buffering as playing. Press play whenever the clock is stuck.
    const deadline: number = Date.now() + 75_000;
    let lastSecs: number = -1;
    let lastMove: number = Date.now();
    let presses: number = 0;
    while (Date.now() < deadline) {
      const nodes: UiNode[] = device.dump();
      const secs: number = playerSeconds(nodes);
      if (secs >= MIN_PLAYED_SECONDS) return { title, playedSeconds: secs };
      if (secs !== lastSecs) {
        lastSecs = secs;
        lastMove = Date.now();
      } else if (Date.now() - lastMove > 6000 && presses < 3) {
        const ytPlay: UiNode | undefined = nodes.find((n) => n.text === 'Play video' || n.desc === 'Play video');
        const appPlay: UiNode | undefined = nodes.find(byLabel('Play'));
        if (ytPlay) await stage.tap(ytPlay, 'Press play on the video');
        else if (appPlay) await stage.tap(appPlay, 'Press Play');
        else {
          const pause: UiNode | undefined = nodes.find(byLabel('Pause'));
          if (pause) {
            device.tap(pause);
            await sleep(800);
            await stage.tap(pause, 'Press Play');
          }
        }
        presses += 1;
        lastMove = Date.now();
      }
      await sleep(1000);
    }
    console.error(`[android] "${title}" never passed 0:0${MIN_PLAYED_SECONDS} (clock ${playerSeconds(device.dump())})`);
    // Did not start: minimize the player and try the next video.
    const minimize: UiNode | undefined = device.find(byLabel('Minimize'));
    if (minimize) device.tap(minimize);
    await sleep(1500);
  }
  throw new Error('No video played for real: three videos never moved past 0:0' + MIN_PLAYED_SECONDS);
}

/** Likes the playing video from the player, picks a reason, saves, and waits for the confirmation. */
export async function rateVideo(device: AndroidDevice, stage: Stage, title: string): Promise<string> {
  await stage.tap(await device.waitFor(byLabel('Like'), 'the Like button'), 'Rate it: tap Like');
  await device.waitFor(byLabel('What was good?'), 'the feedback sheet', 20_000);
  const chips: UiNode[] = device.dump().filter((n) => n.packageName === APP_PACKAGE && n.className === 'android.widget.Button' && n.desc && !['Cancel', 'Save'].includes(n.desc));
  const chip: UiNode | undefined = chips.find((n) => /more like this|useful|well explained|great/i.test(n.desc)) ?? chips[0];
  let reason: string = '';
  if (chip) {
    reason = chip.desc.split('\n')[0] ?? '';
    await stage.tap(chip, `Pick a reason: "${reason}"`);
  }
  await stage.tap(await device.waitFor(byLabel('Save'), 'Save'), 'Save the rating');
  // The "Thanks" message only shows for a few seconds; the thumbs on the video turning to
  // "(tap to undo)" is the lasting sign. Either proves the API accepted it.
  const deadline: number = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const nodes: UiNode[] = device.dump();
    if (nodes.some(byLabel(/Thanks, more like this/))) return reason;
    // The player's capsule shows the saved verdict.
    if (nodes.some((n) => n.packageName === APP_PACKAGE && n.desc === 'Like (tap to undo)')) return reason;
    const tile: UiNode | undefined = nodes.find((n) => isAnyVideoCard(n) && n.desc.split('\n')[0] === title);
    if (tile && isRatedIn(nodes, tile)) return reason;
    await sleep(500);
  }
  throw new Error('No confirmation after saving the rating (no message, thumbs-up not set)');
}

/**
 * Restarts the app (it stays signed in) and checks the rated video comes back from the API with the
 * thumbs-up set, which proves the rating was saved on the server, not just shown locally.
 */
export async function verifyRatingPersisted(device: AndroidDevice, title: string): Promise<void> {
  device.shell(`am force-stop ${APP_PACKAGE}`);
  device.shell(`monkey -p ${APP_PACKAGE} -c android.intent.category.LAUNCHER 1`);
  device.tap(await device.waitFor(isVideosTab, 'the Videos tab after restart', 45_000));
  await device.waitFor(isAnyVideoCard, 'the video list after restart', 45_000);
  const { width, height } = device.screenSize();
  for (let page = 0; page < 12; page++) {
    const nodes: UiNode[] = device.dump();
    const tile: UiNode | undefined = nodes.find((n) => isAnyVideoCard(n) && n.desc.split('\n')[0] === title);
    if (tile) {
      if (isRatedIn(nodes, tile)) return;
      throw new Error(`"${title}" is listed after restart but its thumbs-up is not set`);
    }
    device.shell(`input swipe ${width / 2} ${Math.round(height * 0.75)} ${width / 2} ${Math.round(height * 0.35)} 400`);
    await sleep(1200);
  }
  throw new Error(`"${title}" not found in the video list after restart`);
}

/**
 * Taps "Doesn't match criteria" on the first unrated full-length video in the list and checks the
 * video leaves the list (the server hides it and tunes the topic's AI profile at once).
 */
export async function markFirstNoMatch(device: AndroidDevice, stage: Stage): Promise<string> {
  const tile: UiNode = await findUnratedTile(device, new Set());
  const title: string = tile.desc.split('\n')[0] ?? '';
  const button: UiNode | undefined = device
    .dump()
    .find((n) => n.desc === "Doesn't match criteria" && n.bounds.y1 >= tile.bounds.y1 && n.bounds.y2 <= tile.bounds.y2);
  if (!button) throw new Error(`No "Doesn't match criteria" button on "${title}"`);
  await stage.tap(button, `"Doesn't match criteria": hide "${title}" and teach the AI`);
  const deadline: number = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const nodes: UiNode[] = device.dump();
    if (nodes.some(byLabel(/doesn't match\. The AI will steer away/))) return title;
    if (!nodes.some((n) => isAnyVideoCard(n) && n.desc.split('\n')[0] === title)) return title;
    await sleep(500);
  }
  throw new Error(`"${title}" is still listed after "Doesn't match criteria"`);
}
