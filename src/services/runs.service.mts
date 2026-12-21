import type { Run, RunStatus, RunVideoDetail } from '../types/index.mjs';
import type { RunsRepository } from '../repository/runs.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';

export class RunsService {

  public constructor(
    private readonly runs: RunsRepository,
    private readonly videos: VideosRepository,
  ) {}

  public async list(page: number, pageSize: number, topicId: string | null, status: RunStatus | null): Promise<{ data: Run[]; count: number; page: number; pageSize: number }> {
    const res = await this.runs.list({ page, pageSize, topicId, status });
    return { data: res.runs, count: res.total, page, pageSize };
  }

  public async get(id: string): Promise<Run | null> {
    return this.runs.findById(id);
  }

  public async videosFor(runId: string): Promise<{ videos: RunVideoDetail[]; total: number } | null> {
    const run = await this.runs.findById(runId);
    if (!run) return null;
    const rvs = await this.runs.runVideos(runId);
    const vids = new Map((await this.videos.findByIds(rvs.map((r) => r.videoId))).map((v) => [v.videoId, v]));
    const details: RunVideoDetail[] = [];
    for (const rv of rvs) {
      const v = vids.get(rv.videoId);
      if (!v) continue;
      const { videoId: _ignored, ...scores } = rv;
      details.push({ ...v, ...scores });
    }
    return { videos: details, total: details.length };
  }
}
