// Captures every screen of the Android app to docs/images/mobile-screens/ (dev aid).
// Usage (from e2e/): ANDROID_SERIAL=emulator-5570 node android/screens.mts
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AndroidDevice, byLabel, type UiNode } from './device.mts';
import { directStage, launchApp, loadMobileCredentials, resetToSignedOut, signIn, sleep } from './flows.mts';

const d: AndroidDevice = new AndroidDevice();
const out: string = resolve(process.cwd(), '..', 'docs', 'images', 'mobile-screens');
mkdirSync(out, { recursive: true });
let n: number = 0;

async function shot(name: string, settleMs: number = 2500): Promise<void> {
  await sleep(settleMs);
  n += 1;
  const file: string = resolve(out, `${String(n).padStart(2, '0')}-${name}.png`);
  writeFileSync(file, d.screenshot());
  console.log('saved', file);
}

async function tapLabel(label: string | RegExp, what: string): Promise<void> {
  const node: UiNode = await d.waitFor(byLabel(label), what, 30_000);
  d.tap(node);
}

const tab = (name: string): RegExp => new RegExp(`^${name}\\nTab \\d of 5`);

await resetToSignedOut(d);
const signInButton: UiNode = await launchApp(d);
await shot('sign-in');
await signIn(d, directStage(d), loadMobileCredentials(), signInButton);

await tapLabel(tab('Topics'), 'Topics tab');
await shot('topics', 4000);

await tapLabel(tab('Videos'), 'Videos tab');
await shot('videos', 5000);
await tapLabel('Filters', 'Filters');
await shot('videos-filters');
d.pressKey('BACK');
await sleep(1500);

// Open the first video in the list (its card label has "channel - date" on line 2).
const card: UiNode = await d.waitFor(
  (x) => x.packageName === 'ai.dsylvester.kavixlearning' && /\b[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(x.desc.split('\n')[1] ?? ''),
  'a video card',
);
d.tap(card);
await d.waitFor(byLabel(/^Like( \(tap to undo\))?$/), 'the player', 30_000);
await shot('player', 6000);
d.pressKey('BACK');
await sleep(1500);
await shot('videos-mini-player');

await tapLabel(tab('Queue'), 'Queue tab');
await shot('queue');
await tapLabel(tab('Digest'), 'Digest tab');
await shot('digest', 4000);
await tapLabel(tab('More'), 'More tab');
await shot('more');

for (const [label, name] of [
  [/^Runs/, 'runs'],
  [/^Stats/, 'stats'],
  [/^Blocked videos/, 'blocked'],
  [/^Subscriptions/, 'subscriptions'],
  [/^Settings/, 'settings'],
] as const) {
  await tapLabel(label, name);
  await shot(name, 3500);
  if (name === 'runs') {
    const run: UiNode | undefined = d.dump().find((x) => x.packageName === 'ai.dsylvester.kavixlearning' && /success|failed|running/i.test(x.desc) && x.className !== 'android.widget.Button');
    if (run) {
      d.tap(run);
      await shot('run-detail', 3500);
      d.pressKey('BACK');
      await sleep(1500);
    }
  }
  d.pressKey('BACK');
  await sleep(1500);
}
console.log('done:', n, 'screens');
