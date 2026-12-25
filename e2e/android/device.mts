/**
 * Drives an Android device or emulator over adb, finding elements through the UiAutomator
 * accessibility tree (Flutter publishes its semantics there: labels, tooltips, button text).
 *
 * Written with erasable TypeScript only, so Node can run it without a build step (the video
 * recorder imports it from plain `.mjs`).
 */
import { execFileSync } from 'node:child_process';

export interface UiNode {
  text: string;
  desc: string;
  resourceId: string;
  className: string;
  packageName: string;
  password: boolean;
  focused: boolean;
  bounds: { x1: number; y1: number; x2: number; y2: number };
}

export type NodeMatcher = (node: UiNode) => boolean;

const ATTR = /([a-z-]+)="([^"]*)"/g;

function decode(value: string): string {
  return value
    .replace(/&#10;/g, '\n')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Parses a `uiautomator dump` XML document into a flat list of nodes. */
export function parseNodes(xml: string): UiNode[] {
  const nodes: UiNode[] = [];
  for (const match of xml.matchAll(/<node ([^>]*?)\/?>/g)) {
    const attrs: Record<string, string> = {};
    for (const a of (match[1] ?? '').matchAll(ATTR)) attrs[a[1] ?? ''] = decode(a[2] ?? '');
    const b: RegExpMatchArray | null = (attrs['bounds'] ?? '').match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!b) continue;
    nodes.push({
      text: attrs['text'] ?? '',
      desc: attrs['content-desc'] ?? '',
      resourceId: attrs['resource-id'] ?? '',
      className: attrs['class'] ?? '',
      packageName: attrs['package'] ?? '',
      password: attrs['password'] === 'true',
      focused: attrs['focused'] === 'true',
      bounds: { x1: Number(b[1]), y1: Number(b[2]), x2: Number(b[3]), y2: Number(b[4]) },
    });
  }
  return nodes;
}

/** Matches a node whose visible text or accessibility label equals or matches `label`. */
export function byLabel(label: string | RegExp): NodeMatcher {
  return (n: UiNode): boolean => {
    const values: string[] = [n.text, n.desc].filter((v) => v.length > 0);
    return values.some((v) => (typeof label === 'string' ? v === label || v.split('\n')[0] === label : label.test(v)));
  };
}

export function byResourceId(id: string): NodeMatcher {
  return (n: UiNode): boolean => n.resourceId === id || n.resourceId.endsWith(`:id/${id}`);
}

export function isEditText(n: UiNode): boolean {
  return n.className === 'android.widget.EditText';
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Escapes text for `adb shell input text` (runs through the device's /system/bin/sh). */
function inputTextArg(text: string): string {
  const spaced: string = text.replace(/ /g, '%s');
  return `'${spaced.replace(/'/g, `'\\''`)}'`;
}

export class AndroidDevice {

  public readonly serial: string;

  public constructor(serial: string = process.env['ANDROID_SERIAL'] ?? 'emulator-5554') {
    this.serial = serial;
  }

  public adb(args: string[], opts: { binary?: boolean } = {}): string {
    const out: Buffer = execFileSync('adb', ['-s', this.serial, ...args], { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    return opts.binary ? out.toString('latin1') : out.toString('utf8');
  }

  public shell(command: string): string {
    return this.adb(['shell', command]);
  }

  public dump(): UiNode[] {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const xml: string = this.adb(['exec-out', 'uiautomator', 'dump', '/dev/tty']);
        const start: number = xml.indexOf('<?xml');
        const end: number = xml.lastIndexOf('</hierarchy>');
        if (start >= 0 && end > start) return parseNodes(xml.slice(start, end + '</hierarchy>'.length));
      } catch {
        // uiautomator refuses while the screen is animating ("could not get idle state"); retry.
      }
    }
    return [];
  }

  public find(match: NodeMatcher): UiNode | undefined {
    return this.dump().find(match);
  }

  public async waitFor(match: NodeMatcher, what: string, timeoutMs: number = 30_000): Promise<UiNode> {
    const deadline: number = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const node: UiNode | undefined = this.find(match);
      if (node) return node;
      await sleep(700);
    }
    throw new Error(`Timed out after ${timeoutMs} ms waiting for ${what}`);
  }

  /** Waits for whichever matcher appears first; returns its key. */
  public async waitForAny(matchers: Record<string, NodeMatcher>, timeoutMs: number = 30_000): Promise<{ key: string; node: UiNode }> {
    const deadline: number = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const nodes: UiNode[] = this.dump();
      for (const [key, match] of Object.entries(matchers)) {
        const node: UiNode | undefined = nodes.find(match);
        if (node) return { key, node };
      }
      await sleep(700);
    }
    throw new Error(`Timed out after ${timeoutMs} ms waiting for any of ${Object.keys(matchers).join(', ')}`);
  }

  public center(node: UiNode): { x: number; y: number } {
    return { x: Math.round((node.bounds.x1 + node.bounds.x2) / 2), y: Math.round((node.bounds.y1 + node.bounds.y2) / 2) };
  }

  public tapAt(x: number, y: number): void {
    this.shell(`input tap ${x} ${y}`);
  }

  public tap(node: UiNode): void {
    const { x, y } = this.center(node);
    this.tapAt(x, y);
  }

  /** Types into the focused field. The text is never logged. */
  public typeText(text: string): void {
    this.shell(`input text ${inputTextArg(text)}`);
  }

  public pressKey(key: 'BACK' | 'ENTER' | 'HOME'): void {
    this.shell(`input keyevent KEYCODE_${key}`);
  }

  public isKeyboardShown(): boolean {
    return /mInputShown=true/.test(this.shell('dumpsys input_method | grep mInputShown'));
  }

  /** Closes the on-screen keyboard if it is open (it can cover the button the flow needs next). */
  public async hideKeyboard(): Promise<void> {
    if (!this.isKeyboardShown()) return;
    this.pressKey('BACK');
    const deadline: number = Date.now() + 3000;
    while (Date.now() < deadline && this.isKeyboardShown()) await sleep(200);
    await sleep(400);
  }

  public screenSize(): { width: number; height: number } {
    const m: RegExpMatchArray | null = this.shell('wm size').match(/(\d+)x(\d+)/);
    return { width: Number(m?.[1] ?? 1080), height: Number(m?.[2] ?? 2400) };
  }

  public screenshot(): Buffer {
    return execFileSync('adb', ['-s', this.serial, 'exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
  }

  public foregroundPackage(): string {
    const out: string = this.shell('dumpsys window | grep mCurrentFocus');
    return out.match(/ ([a-zA-Z0-9_.]+)\//)?.[1] ?? '';
  }
}
