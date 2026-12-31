import type { IWeeklyDeps } from '../interfaces/index.mjs';
import { REASONS } from '../feedback/taste.mjs';
import { logger } from '../config/logger.mjs';
import { esc } from './digest-renderer.mjs';

const WEEK_MS: number = 7 * 24 * 3600 * 1000;

export type TopicWeek = {
  topicId: string;
  topicName: string;
  likes: number;
  dislikes: number;
  /** Dislike reasons, most common first. */
  topReasons: { label: string; count: number }[];
  wants: string[];
  avoids: string[];
  pending: { description: string; rationale: string }[];
  newPicks: number;
};

export type WeeklySummary = { subject: string; html: string; text: string; topics: TopicWeek[]; pendingTotal: number };

/**
 * The weekly email: per topic, what was liked and passed on (and why), what the AI learned,
 * how many Better picks it found, and the query changes waiting for the owner.
 */
export class WeeklySummaryService {

  public constructor(private readonly deps: IWeeklyDeps) {}

  public async build(): Promise<WeeklySummary | null> {
    const now = (this.deps.now ?? ((): Date => new Date()))();
    const since = new Date(now.getTime() - WEEK_MS);
    const [feedback, topics, pending, picks, profiles] = await Promise.all([
      this.deps.feedback.since(since),
      this.deps.topics.list(this.deps.ownerSub || null),
      this.deps.suggestions.pendingAll(),
      // The owner reads the summary, so count only the picks the owner can see.
      this.deps.ownerSub ? this.deps.picks.countSinceByTopic(this.deps.ownerSub, since) : Promise.resolve(new Map<string, number>()),
      this.deps.ownerSub ? this.deps.profiles.listForUser(this.deps.ownerSub) : Promise.resolve([]),
    ]);
    const label = new Map(REASONS.map((r) => [r.id as string, r.label]));
    const rows: TopicWeek[] = [];
    for (const t of topics) {
      const fb = feedback.filter((f) => f.topicId === t.id);
      const sug = pending.filter((s) => s.topicId === t.id);
      const profile = profiles.find((p) => p.topicId === t.id);
      const newPicks = picks.get(t.id) ?? 0;
      if (fb.length === 0 && sug.length === 0 && newPicks === 0) continue;
      const reasonCounts = new Map<string, number>();
      for (const f of fb.filter((x) => x.verdict === 'down')) {
        for (const r of f.reasons) reasonCounts.set(r, (reasonCounts.get(r) ?? 0) + 1);
      }
      rows.push({
        topicId: t.id,
        topicName: t.name,
        likes: fb.filter((f) => f.verdict === 'up').length,
        dislikes: fb.filter((f) => f.verdict === 'down').length,
        topReasons: [...reasonCounts].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, count]) => ({ label: label.get(id) ?? id, count })),
        wants: profile?.wants ?? [],
        avoids: profile?.avoids ?? [],
        pending: sug.map((s) => ({ description: describe(s.action, s.before, s.after), rationale: s.rationale })),
        newPicks,
      });
    }
    if (rows.length === 0) return null;
    const pendingTotal = rows.reduce((n, r) => n + r.pending.length, 0);
    const subject = pendingTotal > 0
      ? `Kavix Learning weekly: ${pendingTotal} query change${pendingTotal === 1 ? '' : 's'} to review`
      : 'Kavix Learning weekly: what the AI learned';
    return { subject, html: this.html(rows, subject), text: this.text(rows, subject), topics: rows, pendingTotal };
  }

  private topicLink(topicId: string): string {
    return `${this.deps.webBaseUrl.replace(/\/$/, '')}/videos?topicId=${encodeURIComponent(topicId)}`;
  }

  /** Builds and sends the summary. Returns false when there was nothing to report. */
  public async send(): Promise<boolean> {
    const summary = await this.build();
    if (!summary) {
      logger.info('Weekly summary skipped: nothing this week');
      return false;
    }
    for (const n of this.deps.notifiers) {
      try {
        await n.send(summary.subject, summary.html, summary.text);
      } catch (err: unknown) {
        logger.error('Weekly summary delivery failed', { channel: n.channel, err: err instanceof Error ? err.message : String(err) });
      }
    }
    logger.info('Weekly summary sent', { topics: summary.topics.length, pending: summary.pendingTotal });
    return true;
  }

  private html(rows: TopicWeek[], subject: string): string {
    const link = (topicId: string): string => this.topicLink(topicId);
    const list = (items: string[]): string => (items.length > 0 ? `<ul style="margin:4px 0 8px;padding-left:18px;">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '');
    const body = rows.map((r) => `
<h2 style="margin:24px 0 4px;font-size:18px;"><a href="${esc(link(r.topicId))}" style="color:#222;">${esc(r.topicName)}</a></h2>
<p style="margin:0;color:#555;">&#128077; ${r.likes} · &#128078; ${r.dislikes}${r.newPicks > 0 ? ` · ${r.newPicks} Better pick${r.newPicks === 1 ? '' : 's'} found` : ''}</p>
${r.topReasons.length > 0 ? `<p style="margin:4px 0;color:#555;">Most common reasons: ${esc(r.topReasons.map((x) => `${x.label} (${x.count})`).join(', '))}</p>` : ''}
${r.wants.length > 0 ? `<p style="margin:8px 0 0;"><b>You want</b></p>${list(r.wants)}` : ''}
${r.avoids.length > 0 ? `<p style="margin:8px 0 0;"><b>You skip</b></p>${list(r.avoids)}` : ''}
${r.pending.length > 0 ? `<p style="margin:8px 0 0;"><b>Waiting for your review</b></p><ul style="margin:4px 0 8px;padding-left:18px;">${r.pending.map((p) => `<li>${esc(p.description)}<br><span style="color:#777;">${esc(p.rationale)}</span></li>`).join('')}</ul><p style="margin:0;"><a href="${esc(link(r.topicId))}">Review in Kavix Learning</a></p>` : ''}`).join('');
    return `<!doctype html><html><body style="font-family:Segoe UI,Arial,sans-serif;max-width:640px;margin:0 auto;padding:16px;color:#222;">
<h1 style="margin:0 0 4px;font-size:22px;">${esc(subject)}</h1>
<p style="margin:0 0 8px;color:#666;">The last 7 days of likes and dislikes across your topics.</p>${body}
</body></html>`;
  }

  private text(rows: TopicWeek[], subject: string): string {
    const lines: string[] = [subject, ''];
    for (const r of rows) {
      lines.push(`${r.topicName}: ${r.likes} liked, ${r.dislikes} passed on${r.newPicks > 0 ? `, ${r.newPicks} Better picks` : ''}`);
      if (r.topReasons.length > 0) lines.push(`  Reasons: ${r.topReasons.map((x) => `${x.label} (${x.count})`).join(', ')}`);
      for (const w of r.wants) lines.push(`  + ${w}`);
      for (const a of r.avoids) lines.push(`  - ${a}`);
      for (const p of r.pending) lines.push(`  Review: ${p.description} (${p.rationale})`);
      // Telegram and plain-text email only get this version, so it carries the link too.
      lines.push(`  ${this.topicLink(r.topicId)}`);
      lines.push('');
    }
    return lines.join('\n').trim();
  }
}

function describe(action: string, before: string | null, after: string | null): string {
  switch (action) {
    case 'add': return `Add the query "${after ?? ''}"`;
    case 'replace': return `Change "${before ?? ''}" to "${after ?? ''}"`;
    case 'deactivate': return `Turn off the query "${before ?? ''}"`;
    default: return `Exclude "${after ?? ''}" from "${before ?? ''}"`;
  }
}
