import { Value } from '@sinclair/typebox/value';
import type { Filter } from 'mongodb';
import { VideoSchema, type Video, type VideoSource } from '../types/index.mjs';
import type { IFoundVideo, IVideoQuery, IVideoPage } from '../interfaces/index.mjs';
import type { MongoDatabase, VideoDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

export class VideosRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async upsertFound(video: IFoundVideo, source: VideoSource): Promise<void> {
    await guard('videos.upsertFound', async () => {
      await this.mongo.collections.videos.updateOne(
        { _id: video.videoId },
        {
          $set: {
            title: video.title,
            description: video.description,
            channelId: video.channelId,
            channelTitle: video.channelTitle,
            publishedAt: new Date(video.publishedAt),
            url: video.url,
            thumbnailUrl: video.thumbnailUrl,
            isShort: video.isShort,
            defaultLanguage: video.defaultLanguage,
            ...(video.durationSeconds !== undefined && video.durationSeconds !== null ? { durationSeconds: video.durationSeconds } : {}),
          },
          $setOnInsert: { firstSeenAt: new Date(), source, parentCategory: null, subCategory: null },
        },
        { upsert: true },
      );
    });
  }

  public async setCategory(videoId: string, parentCategory: string | null, subCategory: string | null): Promise<boolean> {
    return guard('videos.setCategory', async () => {
      const res = await this.mongo.collections.videos.updateOne({ _id: videoId }, { $set: { parentCategory, subCategory } });
      return res.matchedCount === 1;
    });
  }

  public async setShort(videoId: string, isShort: boolean): Promise<boolean> {
    return guard('videos.setShort', async () => {
      const res = await this.mongo.collections.videos.updateOne({ _id: videoId }, { $set: { isShort } });
      return res.matchedCount === 1;
    });
  }

  public async findById(videoId: string): Promise<Video | null> {
    return guard('videos.findById', async () => {
      const doc = await this.mongo.collections.videos.findOne({ _id: videoId });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async findByIds(videoIds: string[]): Promise<Video[]> {
    return guard('videos.findByIds', async () => {
      const docs = await this.mongo.collections.videos.find({ _id: { $in: videoIds } }).toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async query(q: IVideoQuery): Promise<IVideoPage> {
    return guard('videos.query', async () => {
      const filter = this.buildFilter(q);
      const [docs, total] = await Promise.all([
        this.mongo.collections.videos
          .find(filter)
          .sort({ publishedAt: -1 })
          .skip((q.page - 1) * q.pageSize)
          .limit(q.pageSize)
          .toArray(),
        this.mongo.collections.videos.countDocuments(filter),
      ]);
      return { videos: docs.map((d) => this.toDomain(d)), total };
    });
  }

  /** Categories in use, across all videos or only `videoIds` (one user's feed). */
  public async listCategories(videoIds: string[] | null = null): Promise<string[]> {
    return guard('videos.listCategories', async () => {
      const values = await this.mongo.collections.videos.distinct('parentCategory', videoIds === null ? {} : { _id: { $in: videoIds } });
      return values.filter((v): v is string => typeof v === 'string' && v.length > 0).sort();
    });
  }

  public async delete(videoId: string): Promise<boolean> {
    return guard('videos.delete', async () => {
      const res = await this.mongo.collections.videos.deleteOne({ _id: videoId });
      return res.deletedCount === 1;
    });
  }

  public async count(): Promise<number> {
    return guard('videos.count', async () => this.mongo.collections.videos.countDocuments());
  }

  private buildFilter(q: IVideoQuery): Filter<VideoDoc> {
    const and: Filter<VideoDoc>[] = [];
    if (q.firstSeenOn) {
      const start = new Date(`${q.firstSeenOn}T00:00:00.000Z`);
      const end = new Date(start.getTime() + 24 * 3600 * 1000);
      and.push({ firstSeenAt: { $gte: start, $lt: end } });
    }
    if (q.englishOnly) {
      and.push({ $or: [{ defaultLanguage: '' }, { defaultLanguage: { $regex: '^en' } }] });
    }
    if (q.isShort !== null) and.push({ isShort: q.isShort });
    if (q.videoIds !== null) and.push({ _id: { $in: q.videoIds } });
    if (q.source !== null) and.push({ source: q.source });
    if (q.category !== null) and.push({ parentCategory: q.category });
    if (q.publishedAfter !== null) and.push({ publishedAt: { $gte: q.publishedAfter } });
    if (q.excludeVideoIds.length > 0) and.push({ _id: { $nin: q.excludeVideoIds } });
    if (q.excludeChannelIds.length > 0) and.push({ channelId: { $nin: q.excludeChannelIds } });
    return and.length > 0 ? { $and: and } : {};
  }

  private toDomain(doc: VideoDoc): Video {
    return Value.Parse(VideoSchema, {
      videoId: doc._id,
      title: doc.title,
      description: doc.description ?? '',
      channelId: doc.channelId ?? null,
      channelTitle: doc.channelTitle ?? null,
      publishedAt: doc.publishedAt.toISOString(),
      url: doc.url,
      thumbnailUrl: doc.thumbnailUrl ?? null,
      firstSeenAt: doc.firstSeenAt.toISOString(),
      isShort: doc.isShort,
      defaultLanguage: doc.defaultLanguage ?? '',
      source: doc.source ?? 'topic',
      parentCategory: doc.parentCategory ?? null,
      subCategory: doc.subCategory ?? null,
      durationSeconds: doc.durationSeconds ?? null,
    });
  }
}
