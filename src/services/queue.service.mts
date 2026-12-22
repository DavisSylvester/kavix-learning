import type { QueueItem } from '../types/index.mjs';
import type { QueueRepository } from '../repository/queue.repository.mjs';
import type { VideosRepository } from '../repository/videos.repository.mjs';

/** The signed-in user's watch queue (shared by the web and mobile apps). */
export class QueueService {

  public constructor(
    private readonly queue: QueueRepository,
    private readonly videos: VideosRepository,
  ) {}

  public async list(userId: string): Promise<QueueItem[]> {
    return this.queue.list(userId);
  }

  public async add(userId: string, videoId: string): Promise<QueueItem | null> {
    const video = await this.videos.findById(videoId);
    if (!video) return null;
    return this.queue.add({ userId, videoId, title: video.title, channelTitle: video.channelTitle, thumbnailUrl: video.thumbnailUrl });
  }

  public async remove(userId: string, videoId: string): Promise<boolean> {
    return this.queue.remove(userId, videoId);
  }

  public async reorder(userId: string, videoIds: string[]): Promise<QueueItem[]> {
    return this.queue.reorder(userId, videoIds);
  }

  public async clear(userId: string): Promise<number> {
    return this.queue.clear(userId);
  }
}
