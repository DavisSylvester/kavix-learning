import type { Run, RunVideoDetail, VideoSource } from '../types/index.mjs';
import type { IVideoExclusions } from '../interfaces/index.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { RunsService } from './runs.service.mjs';

export type DigestSection = { category: string; videos: RunVideoDetail[] };
export type LatestDigest = { generatedAt: string | null; sections: DigestSection[] };

/** The latest digest: videos marked for the email in the newest successful run(s), grouped by category. */
export class DigestService {

  public constructor(
    private readonly runs: RunsRepository,
    private readonly runsService: RunsService,
    private readonly exclusions: IVideoExclusions,
  ) {}

  public async latest(source: VideoSource | null): Promise<LatestDigest> {
    const runs: Run[] = [];
    if (source !== 'subscription') runs.push(...(await this.runs.latestSuccessPerTopic()));
    if (source !== 'topic') {
      const sub = await this.runs.latestOfSource('subscription', true);
      if (sub) runs.push(sub);
    }
    const blocked = await this.exclusions.current();
    const picked: RunVideoDetail[] = [];
    const seen = new Set<string>();
    for (const run of runs) {
      const detail = await this.runsService.videosFor(run.id);
      for (const v of detail?.videos ?? []) {
        if (!v.includedInEmail || blocked.videoIds.includes(v.videoId)) continue;
        if (v.channelId !== null && blocked.channelIds.includes(v.channelId)) continue;
        if (seen.has(v.videoId)) continue;
        seen.add(v.videoId);
        picked.push(v);
      }
    }
    picked.sort((a, b) => b.finalScore - a.finalScore);
    const sections = new Map<string, RunVideoDetail[]>();
    for (const v of picked) {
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
