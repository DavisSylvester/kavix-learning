import type { IFoundVideo } from '../interfaces/index.mjs';
import type { RatingLinkSigner } from './rating-links.mjs';

export type DigestVideo = Pick<IFoundVideo, 'videoId' | 'title' | 'channelTitle' | 'publishedAt' | 'url' | 'thumbnailUrl'> & {
  summary: string;
  reason: string;
  category?: string | null;
};

export type DigestInput = { title: string; dateLabel: string; topicId: string | null; videos: DigestVideo[] };

export type RenderedDigest = { html: string; text: string };

/** Renders a digest as email-safe HTML plus a plain-text version (for Telegram and text email). */
export class DigestRenderer {

  public constructor(
    private readonly links: RatingLinkSigner,
    private readonly webBaseUrl: string,
  ) {}

  public render(input: DigestInput): RenderedDigest {
    const groups = new Map<string, DigestVideo[]>();
    for (const v of input.videos) {
      const key = v.category ?? '';
      groups.set(key, [...(groups.get(key) ?? []), v]);
    }
    const sections = [...groups.entries()]
      .map(([category, vids]) => `${category ? `<h2 style="margin:28px 0 4px;font-size:18px;color:#444;">${esc(category)}</h2>` : ''}${vids.map((v) => this.card(v, input.topicId)).join('')}`)
      .join('');
    const html = `<!doctype html>
<html><body style="font-family:Arial,Helvetica,sans-serif;max-width:760px;margin:auto;padding:24px;background:#fafafa;color:#222;">
<h1 style="margin:0 0 4px;font-size:24px;">${esc(input.title)}</h1>
<p style="margin:0 0 16px;color:#666;">${esc(input.dateLabel)} · <a href="${esc(this.webBaseUrl)}">Open YouTube Digest</a></p>
${sections}
</body></html>`;
    const lines: string[] = [input.title, input.dateLabel];
    let n = 0;
    for (const [category, vids] of groups) {
      lines.push('', category ? `== ${category} ==` : '');
      for (const v of vids) {
        n++;
        lines.push(`${n}. ${v.title}${v.channelTitle ? ` (${v.channelTitle})` : ''}`, v.summary, v.url, '');
      }
    }
    const text = lines.join('\n').trim();
    return { html, text };
  }

  private card(v: DigestVideo, topicId: string | null): string {
    const rate = this.links.enabled
      ? `<p style="margin:8px 0 0;font-size:14px;">Rate:
        <a href="${esc(this.links.link(v.videoId, topicId, 5))}">Love it</a> ·
        <a href="${esc(this.links.link(v.videoId, topicId, 4))}">Good</a> ·
        <a href="${esc(this.links.link(v.videoId, topicId, 3))}">Meh</a> ·
        <a href="${esc(this.links.link(v.videoId, topicId, 1))}">Not for me</a></p>`
      : '';
    return `<div style="background:#fff;border:1px solid #e3e3e3;border-radius:10px;padding:16px;margin:14px 0;">
  ${v.thumbnailUrl ? `<a href="${esc(v.url)}"><img src="${esc(v.thumbnailUrl)}" alt="" style="max-width:100%;border-radius:8px;" /></a>` : ''}
  <h3 style="margin:10px 0 4px;font-size:18px;"><a href="${esc(v.url)}" style="color:#111;text-decoration:none;">${esc(v.title)}</a></h3>
  <p style="margin:0 0 8px;color:#666;font-size:14px;">${esc(v.channelTitle ?? 'Unknown channel')} · ${esc(v.publishedAt.slice(0, 10))}</p>
  <p style="margin:0 0 6px;">${esc(v.summary)}</p>
  <p style="margin:0;color:#555;font-size:14px;"><em>${esc(v.reason)}</em></p>
  ${rate}
</div>`;
  }
}

function esc(s: string): string {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}
