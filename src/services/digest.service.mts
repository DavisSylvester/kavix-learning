import type { Run, RunVideoDetail, VideoSource } from '../types/index.mjs';
import type { IVideoExclusions } from '../interfaces/index.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { RunsService } from './runs.service.mjs';
import type { TasteRepository } from '../repository/taste.repository.mjs';
import { isHidden, tasteAdjustment } from '../feedback/taste.mjs';

export type DigestSection = { category: string; videos: RunVideoDetail[] };
export type LatestDigest = { generatedAt: string | null; sections: DigestSection[] };

/** The latest digest: videos marked for the email in the newest successful run(s), grouped by category. */
export class DigestService {

  public constructor(
    private readonly runs: RunsRepository,
    private readonly runsService: RunsService,
    private readonly exclusions: IVideoExclusions,
    private readonly taste: TasteRepository,
  ) {}

  /** The caller's latest digest: their own runs, their blocks and hides, ordered by their taste. */
  public async latest(source: VideoSource | null, userId: string): Promise<LatestDigest> {
    const runs: Run[] = [];
    if (source !== 'subscription') runs.push(...(await this.runs.latestSuccessPerTopic(userId)));
    if (source !== 'topic') {
      const sub = await this.runs.latestOfSource(userId, 'subscription', true);
      if (sub) runs.push(sub);
    }
    const blocked = await this.exclusions.current(userId);
    const picked: { v: RunVideoDetail; personal: number }[] = [];
    const seen = new Set<string>();
    for (const run of runs) {
      const taste = await this.taste.load(userId, run.topicId);
      const detail = await this.runsService.videosFor(userId, run.id);
      for (const v of detail?.videos ?? []) {
        if (!v.includedInEmail || blocked.videoIds.includes(v.videoId)) continue;
        if (v.channelId !== null && blocked.channelIds.includes(v.channelId)) continue;
        if (seen.has(v.videoId) || isHidden(v, taste)) continue;
        seen.add(v.videoId);
        picked.push({ v, personal: v.finalScore + tasteAdjustment(v, taste) * 0.55 });
      }
    }
    picked.sort((a, b) => b.personal - a.personal);
    const sections = new Map<string, RunVideoDetail[]>();
    for (const { v } of picked) {
      const key = v.parentCategory ?? 'Uncategorized';
      sections.set(key, [...(sections.get(key) ?? []), v]);
    }
    const finished = runs.map((r) => r.finishedAt).filter((d): d is string => d !== null).sort();
    return {
      generatedAt: finished.at(-1) ?? null,
      sections: [...sections].map(([category, videos]) => ({ category, videos })),
    };
  }
}
