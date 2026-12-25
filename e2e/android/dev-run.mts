// Dev aid: runs the flow step by step with the direct stage. Usage: node android/dev-run.mts [signin|play|rate]
import { AndroidDevice } from './device.mts';
import { directStage, launchApp, loadMobileCredentials, playFirstVideo, rateVideo, resetToSignedOut, signIn } from './flows.mts';

const d: AndroidDevice = new AndroidDevice();
const stage = directStage(d);
const upTo: string = process.argv[2] ?? 'signin';
if (upTo === 'signin' || upTo === 'all') {
  await resetToSignedOut(d);
  const btn = await launchApp(d);
  await signIn(d, stage, loadMobileCredentials(), btn);
  console.log('signed in');
}
if (upTo === 'play' || upTo === 'all') console.log('playing', await playFirstVideo(d, stage));
if (upTo === 'rate' || upTo === 'all') console.log('rated with reason', await rateVideo(d, stage, process.argv[3] ?? ''));
