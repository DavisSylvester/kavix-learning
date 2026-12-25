/**
 * A `Stage` for the recorded video: before each device action it puts an invisible control over the
 * element on the mirrored phone screen and acts on THAT with Playwright, so the playwright-video skill
 * shows its cursor, spotlight and caption on the right spot; the control forwards the tap to the device.
 */
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import type { AndroidDevice, UiNode } from './device.mts';
import type { Stage } from './flows.mts';
import { SCREEN_CSS_HEIGHT } from './mirror.mts';

type SayFn = (text: string | null) => void;

async function loadSay(): Promise<SayFn> {
  const file: string = path.join(os.homedir(), '.claude', 'skills', 'playwright-video', 'instrument.mjs');
  const mod: { say: SayFn } = await import(pathToFileURL(file).href);
  return mod.say;
}

export interface MirrorStage extends Stage {
  /** Points at an element with a caption without touching it (a staged hover). */
  show(node: UiNode, caption: string): Promise<void>;
}

export async function mirrorStage(page: Page, device: AndroidDevice): Promise<MirrorStage> {
  const say: SayFn = await loadSay();
  const { height } = device.screenSize();
  const scale: number = SCREEN_CSS_HEIGHT / height;
  let seq: number = 0;

  const place = async (node: UiNode, kind: 'button' | 'input' | 'password', label: string, forward: boolean = true): Promise<string> => {
    seq += 1;
    const id: string = `hs-${seq}`;
    const c = device.center(node);
    await page.evaluate(
      ({ id, kind, label, rect, tap, forward }) => {
        const host: HTMLElement = document.getElementById('hotspots')!;
        const el: HTMLButtonElement | HTMLInputElement = kind === 'button' ? document.createElement('button') : document.createElement('input');
        if (el instanceof HTMLInputElement) el.type = kind === 'password' ? 'password' : 'text';
        el.id = id;
        el.setAttribute('aria-label', label);
        Object.assign(el.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
        if (kind === 'button' && forward) {
          el.addEventListener('click', () => void fetch(`/tap?x=${tap.x}&y=${tap.y}`, { method: 'POST' }));
        }
        host.appendChild(el);
      },
      {
        id,
        kind,
        label,
        rect: {
          x: node.bounds.x1 * scale,
          y: node.bounds.y1 * scale,
          w: Math.max(24, (node.bounds.x2 - node.bounds.x1) * scale),
          h: Math.max(24, (node.bounds.y2 - node.bounds.y1) * scale),
        },
        tap: c,
        forward,
      },
    );
    return id;
  };

  const remove = async (id: string): Promise<void> => {
    await page.evaluate((id: string) => document.getElementById(id)?.remove(), id);
  };

  return {
    tap: async (node: UiNode, caption: string): Promise<void> => {
      const id: string = await place(node, 'button', caption);
      say(caption);
      await page.locator(`#${id}`).click();
      await remove(id);
    },
    type: async (node: UiNode, text: string, caption: string): Promise<void> => {
      device.tap(node);
      const id: string = await place(node, node.password ? 'password' : 'input', caption);
      say(caption);
      await page.locator(`#${id}`).fill(text);
      device.typeText(text);
      await remove(id);
    },
    show: async (node: UiNode, caption: string): Promise<void> => {
      const id: string = await place(node, 'button', caption, false);
      say(caption);
      await page.locator(`#${id}`).hover();
      await remove(id);
    },
    note: async (): Promise<void> => undefined,
  };
}
