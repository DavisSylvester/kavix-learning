// Dev aid: prints the current screen's labelled nodes (never EditText contents of password fields).
import { AndroidDevice } from './device.mts';

const d: AndroidDevice = new AndroidDevice();
console.log('foreground:', d.foregroundPackage());
for (const n of d.dump()) {
  if (!n.text && !n.desc && !n.resourceId) continue;
  const text: string = n.password ? '<password>' : n.text;
  console.log(`${n.className.split('.').pop()} text=${JSON.stringify(text)} desc=${JSON.stringify(n.desc)} id=${n.resourceId} [${n.bounds.x1},${n.bounds.y1}][${n.bounds.x2},${n.bounds.y2}]`);
}
