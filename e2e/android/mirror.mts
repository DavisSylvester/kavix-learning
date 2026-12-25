/**
 * Streams an Android device's screen into a local web page, so a Playwright recording (the
 * playwright-video skill) can film a native app. The page shows the phone; the flow places an
 * invisible button over the element it is about to tap, Playwright clicks that button (so the
 * recording shows its cursor, spotlight and caption), and the click is forwarded to the device.
 *
 *   GET  /          the stage page (phone frame + live screen)
 *   GET  /stream    the screen as MJPEG (adb screenrecord -> ffmpeg)
 *   POST /tap?x=&y= taps the device at device pixels
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AndroidDevice } from './device.mts';

export interface Mirror {
  url: string;
  close(): Promise<void>;
}

/** Height of the phone screen on the 1920x1080 stage, in CSS pixels. */
export const SCREEN_CSS_HEIGHT = 940;

function page(width: number, height: number, title: string, subtitle: string): string {
  const cssW: number = Math.round((SCREEN_CSS_HEIGHT * width) / height);
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>
  html, body { margin: 0; height: 100%; background: radial-gradient(ellipse at 30% 20%, #1d2740 0%, #0b0f1a 70%); font-family: 'Segoe UI', Roboto, sans-serif; color: #e8ecf6; overflow: hidden; }
  .wrap { display: flex; align-items: center; justify-content: center; gap: 96px; height: 100%; }
  .side { width: 560px; }
  .side h1 { font-size: 52px; margin: 0 0 16px; font-weight: 650; letter-spacing: -0.5px; }
  .side p { font-size: 26px; line-height: 1.45; color: #aeb8d0; margin: 0; }
  .badge { display: inline-block; margin-bottom: 22px; padding: 6px 14px; border-radius: 999px; background: #22305a; color: #9fb6ff; font-size: 18px; letter-spacing: 1px; text-transform: uppercase; }
  .phone { position: relative; padding: 18px; border-radius: 54px; background: #05070c; box-shadow: 0 0 0 2px #2a3350, 0 40px 120px rgba(0,0,0,.6); }
  .screen { position: relative; width: ${cssW}px; height: ${SCREEN_CSS_HEIGHT}px; border-radius: 38px; overflow: hidden; background: #000; }
  .screen img { display: block; width: 100%; height: 100%; }
  #hotspots { position: absolute; inset: 0; }
  #hotspots button, #hotspots input { position: absolute; margin: 0; padding: 0; border: 0; background: transparent; color: transparent; caret-color: transparent; outline: none; font-size: 1px; cursor: pointer; }
</style></head>
<body><div class="wrap">
  <div class="side"><div class="badge">Android app</div><h1>${title}</h1><p>${subtitle}</p></div>
  <div class="phone"><div class="screen" id="screen"><img id="live" alt="Phone screen"><div id="hotspots"></div></div></div>
</div>
<script>window.addEventListener('load', () => { document.getElementById('live').src = '/stream'; });</script>
</body></html>`;
}

export async function startMirror(device: AndroidDevice, opts: { title: string; subtitle: string }): Promise<Mirror> {
  const { width, height } = device.screenSize();
  const clients: Set<ServerResponse> = new Set();
  let stopped: boolean = false;
  let recorder: ChildProcess | null = null;
  let encoder: ChildProcess | null = null;

  let lastFrameAt: number = 0;
  let latest: { type: string; body: Buffer } | null = null;

  const publish = (type: string, body: Buffer): void => {
    latest = { type, body };
    lastFrameAt = Date.now();
    const head: Buffer = Buffer.from(`--frame\r\nContent-Type: ${type}\r\nContent-Length: ${body.length}\r\n\r\n`);
    for (const res of clients) res.write(Buffer.concat([head, body, Buffer.from('\r\n')]));
  };

  // screenrecord only sends a frame when the screen changes, and ffmpeg's parser holds each frame
  // until the next one starts. An access unit delimiter after every quiet burst ends the frame at
  // once; the decode errors it causes are harmless (-max_error_rate 1).
  const AUD: Buffer = Buffer.from([0, 0, 0, 1, 9, 0xf0]);
  const hasSlice = (c: Buffer): boolean => {
    for (let i = 0; i + 3 < c.length; i++) {
      if (c[i] === 0 && c[i + 1] === 0 && c[i + 2] === 1) {
        const t: number = (c[i + 3] ?? 0) & 0x1f;
        if (t === 1 || t === 5) return true;
      }
    }
    return false;
  };

  // screenrecord stops after its time limit (max 180 s); restart it for as long as the mirror runs.
  const startCapture = (): void => {
    if (stopped) return;
    recorder = spawn('adb', ['-s', device.serial, 'exec-out', 'screenrecord', '--output-format=h264', '--size', `${width / 2}x${height / 2}`, '--bit-rate', '8000000', '--time-limit', '170', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    encoder = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'quiet', '-max_error_rate', '1', '-flags', 'low_delay', '-probesize', '32768', '-use_wallclock_as_timestamps', '1', '-f', 'h264', '-i', 'pipe:0', '-fps_mode', 'passthrough', '-vf', 'format=yuvj420p', '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '3', 'pipe:1'], { stdio: ['pipe', 'pipe', 'ignore'] });
    const enc: ChildProcess = encoder;
    enc.stdin?.on('error', () => undefined);
    let idle: NodeJS.Timeout | undefined;
    let sawSlice: boolean = false;
    recorder.stdout?.on('data', (chunk: Buffer) => {
      enc.stdin?.write(chunk);
      if (hasSlice(chunk)) sawSlice = true;
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (sawSlice) {
          enc.stdin?.write(AUD);
          sawSlice = false;
        }
      }, 40);
    });
    // Split ffmpeg's concatenated JPEGs at each end-of-image marker.
    let pending: Buffer = Buffer.alloc(0);
    enc.stdout?.on('data', (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      for (;;) {
        const eoi: number = pending.indexOf(Buffer.from([0xff, 0xd9]));
        if (eoi < 0) break;
        const soi: number = pending.indexOf(Buffer.from([0xff, 0xd8]));
        if (soi >= 0 && soi < eoi) publish('image/jpeg', pending.subarray(soi, eoi + 2));
        pending = pending.subarray(eoi + 2);
      }
    });
    recorder.on('exit', () => {
      enc.stdin?.end();
      setTimeout(startCapture, 200);
    });
  };
  startCapture();

  // When nothing has changed for a while, send a real screenshot so a still screen is always current.
  let capturing: boolean = false;
  const refresher: NodeJS.Timeout = setInterval(() => {
    if (stopped || capturing || Date.now() - lastFrameAt < 500) return;
    capturing = true;
    const cap: ChildProcess = spawn('adb', ['-s', device.serial, 'exec-out', 'screencap', '-p'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const parts: Buffer[] = [];
    cap.stdout?.on('data', (c: Buffer) => parts.push(c));
    cap.on('close', () => {
      capturing = false;
      const png: Buffer = Buffer.concat(parts);
      if (png.length > 1000 && Date.now() - lastFrameAt >= 500) publish('image/png', png);
    });
  }, 300);
  refresher.unref();

  const server: Server = createServer((req: IncomingMessage, res: ServerResponse): void => {
    const url: URL = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/stream') {
      res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame', 'Cache-Control': 'no-store' });
      clients.add(res);
      if (latest) {
        const f: { type: string; body: Buffer } = latest;
        res.write(Buffer.concat([Buffer.from(`--frame\r\nContent-Type: ${f.type}\r\nContent-Length: ${f.body.length}\r\n\r\n`), f.body, Buffer.from('\r\n')]));
      }
      req.on('close', () => clients.delete(res));
      return;
    }
    if (url.pathname === '/tap' && req.method === 'POST') {
      device.tapAt(Number(url.searchParams.get('x')), Number(url.searchParams.get('y')));
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(width, height, opts.title, opts.subtitle));
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  // Never keep the process alive on its own, and never leave adb/ffmpeg running after it exits.
  server.unref();
  process.once('exit', () => {
    stopped = true;
    recorder?.kill();
    encoder?.kill();
  });
  const port: number = (server.address() as AddressInfo).port;

  return {
    url: `http://127.0.0.1:${port}/`,
    close: async (): Promise<void> => {
      stopped = true;
      clearInterval(refresher);
      for (const res of clients) res.end();
      recorder?.kill();
      encoder?.kill();
      await new Promise<void>((r) => server.close(() => r()));
    },
  };
}
