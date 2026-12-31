import type { IRunListQuery } from '../interfaces/index.mjs';
import { Value } from '@sinclair/typebox/value';
import type { Filter } from 'mongodb';
import { RunSchema, RunVideoSchema, type Run, type RunVideo, type VideoSource } from '../types/index.mjs';
import type { MongoDatabase, RunDoc, RunVideoDoc } from './mongo.mjs';
import { guard } from './guard.mjs';

export type RunFinish = Pick<RunDoc, 'status' | 'discoveredCount' | 'shortlistedCount' | 'emailedCount' | 'ranker' | 'rankerNote' | 'htmlPath' | 'error'>;

export type RunVideoScores = Pick<RunVideoDoc, 'ruleScore' | 'llmScore' | 'finalScore' | 'reason' | 'summary' | 'tags'>;

/** Runs (one per topic search or subscription sweep) and the videos each run found. */
export class RunsRepository {

  public constructor(private readonly mongo: MongoDatabase) {}

  public async start(run: Pick<RunDoc, '_id' | 'ownerId' | 'source' | 'topicId' | 'topicName' | 'publishedAfter'>): Promise<void> {
    await guard('runs.start', async () => {
      await this.mongo.collections.runs.insertOne({
        ...run,
        startedAt: new Date(),
        finishedAt: null,
        status: 'running',
        discoveredCount: 0,
        shortlistedCount: 0,
        emailedCount: 0,
        ranker: null,
        rankerNote: null,
        htmlPath: null,
        error: null,
      });
    });
  }

  public async finish(runId: string, result: RunFinish): Promise<void> {
    await guard('runs.finish', async () => {
      await this.mongo.collections.runs.updateOne({ _id: runId }, { $set: { ...result, finishedAt: new Date() } });
    });
  }

  public async lastSuccessFinishedAt(ownerId: string, source: VideoSource, topicId: string | null): Promise<Date | null> {
    return guard('runs.lastSuccessFinishedAt', async () => {
      const doc = await this.mongo.collections.runs.findOne(
        { ownerId, source, topicId, status: 'success' },
        { sort: { finishedAt: -1 }, projection: { finishedAt: 1 } },
      );
      return doc?.finishedAt ?? null;
    });
  }

  /** The run only if it belongs to `ownerId`; anyone else's run reads as missing. */
  public async findOwned(id: string, ownerId: string): Promise<Run | null> {
    return guard('runs.findOwned', async () => {
      const doc = await this.mongo.collections.runs.findOne({ _id: id, ownerId });
      return doc ? this.toDomain(doc) : null;
    });
  }

  public async list(q: IRunListQuery): Promise<{ runs: Run[]; total: number }> {
    return guard('runs.list', async () => {
      const filter: Filter<RunDoc> = { ownerId: q.ownerId };
      if (q.topicId !== null) filter.topicId = q.topicId;
      if (q.status !== null) filter.status = q.status;
      const [docs, total] = await Promise.all([
        this.mongo.collections.runs.find(filter).sort({ startedAt: -1 }).skip((q.page - 1) * q.pageSize).limit(q.pageSize).toArray(),
        this.mongo.collections.runs.countDocuments(filter),
      ]);
      return { runs: docs.map((d) => this.toDomain(d)), total };
    });
  }

  public async latestByTopic(ownerId: string): Promise<Map<string, Run>> {
    return guard('runs.latestByTopic', async () => {
      const docs = await this.mongo.collections.runs
        .aggregate<RunDoc>([
          { $match: { ownerId, topicId: { $ne: null } } },
          { $sort: { startedAt: -1 } },
          { $group: { _id: '$topicId', doc: { $first: '$$ROOT' } } },
          { $replaceRoot: { newRoot: '$doc' } },
        ])
        .toArray();
      return new Map(docs.map((d) => [d.topicId ?? '', this.toDomain(d)]));
    });
  }

  /** One user's most recent run of a source (optionally only successful ones). */
  public async latestOfSource(ownerId: string, source: VideoSource, onlySuccess: boolean): Promise<Run | null> {
    return guard('runs.latestOfSource', async () => {
      const doc = await this.mongo.collections.runs.findOne(
        onlySuccess ? { ownerId, source, status: 'success' } : { ownerId, source },
        { sort: { startedAt: -1 } },
      );
      return doc ? this.toDomain(doc) : null;
    });
  }

  /** The latest successful run of each of one user's topics. */
  public async latestSuccessPerTopic(ownerId: string): Promise<Run[]> {
    return guard('runs.latestSuccessPerTopic', async () => {
      const docs = await this.mongo.collections.runs
        .aggregate<RunDoc>([
          { $match: { ownerId, source: 'topic', topicId: { $ne: null }, status: 'success' } },
          { $sort: { startedAt: -1 } },
          { $group: { _id: '$topicId', doc: { $first: '$$ROOT' } } },
          { $replaceRoot: { newRoot: '$doc' } },
        ])
        .toArray();
      return docs.map((d) => this.toDomain(d));
    });
  }

  public async countStartedBetween(ownerId: string, start: Date, end: Date): Promise<number> {
    return guard('runs.countStartedBetween', async () => this.mongo.collections.runs.countDocuments({ ownerId, startedAt: { $gte: start, $lt: end } }));
  }

  public async idsStartedBetween(ownerId: string, start: Date, end: Date): Promise<string[]> {
    return guard('runs.idsStartedBetween', async () => {
      const docs = await this.mongo.collections.runs.find({ ownerId, startedAt: { $gte: start, $lt: end } }, { projection: { _id: 1 } }).toArray();
      return docs.map((d) => d._id);
    });
  }

  public async deleteForTopic(topicId: string): Promise<void> {
    await guard('runs.deleteForTopic', async () => {
      await Promise.all([
        this.mongo.collections.runs.deleteMany({ topicId }),
        this.mongo.collections.runVideos.deleteMany({ topicId }),
      ]);
    });
  }

  /** Records that a run found a video. Safe to call twice for the same run + video. */
  public async attachVideo(runId: string, ownerId: string, topicId: string | null, videoId: string, queryText: string): Promise<void> {
    await guard('runs.attachVideo', async () => {
      await this.mongo.collections.runVideos.updateOne(
        { runId, videoId },
        {
          $setOnInsert: {
            runId, ownerId, topicId, videoId, queryText,
            ruleScore: 0, llmScore: 0, finalScore: 0, reason: null, summary: null, tags: [], includedInEmail: false, rankPosition: null,
          },
        },
        { upsert: true },
      );
    });
  }

  public async scoreVideo(runId: string, videoId: string, scores: RunVideoScores): Promise<void> {
    await guard('runs.scoreVideo', async () => {
      await this.mongo.collections.runVideos.updateOne({ runId, videoId }, { $set: scores });
    });
  }

  public async markEmailed(runId: string, videoId: string, rankPosition: number): Promise<void> {
    await guard('runs.markEmailed', async () => {
      await this.mongo.collections.runVideos.updateOne({ runId, videoId }, { $set: { includedInEmail: true, rankPosition } });
    });
  }

  public async runVideos(runId: string): Promise<RunVideo[]> {
    return guard('runs.runVideos', async () => {
      const docs = await this.mongo.collections.runVideos.find({ runId }).sort({ finalScore: -1 }).toArray();
      return docs.map((d) => this.runVideoToDomain(d));
    });
  }

  public async videoIdsForTopic(topicId: string): Promise<string[]> {
    return guard('runs.videoIdsForTopic', async () => {
      const ids = await this.mongo.collections.runVideos.distinct('videoId', { topicId });
      return ids.filter((v): v is string => typeof v === 'string');
    });
  }

  /** Every video one user's runs found (their feed). */
  public async videoIdsForOwner(ownerId: string): Promise<string[]> {
    return guard('runs.videoIdsForOwner', async () => {
      const ids = await this.mongo.collections.runVideos.distinct('videoId', { ownerId });
      return ids.filter((v): v is string => typeof v === 'string');
    });
  }

  /** True when one of the user's runs found the video. */
  public async ownerHasVideo(ownerId: string, videoId: string): Promise<boolean> {
    return guard('runs.ownerHasVideo', async () => (await this.mongo.collections.runVideos.countDocuments({ ownerId, videoId }, { limit: 1 })) > 0);
  }

  /** The user's topic whose run found this video most recently (null for subscription-only videos). */
  public async latestTopicForVideo(ownerId: string, videoId: string): Promise<string | null> {
    return guard('runs.latestTopicForVideo', async () => {
      const doc = await this.mongo.collections.runVideos.find({ ownerId, videoId, topicId: { $ne: null } }).sort({ _id: -1 }).limit(1).next();
      return doc?.topicId ?? null;
    });
  }

  public async videoCountsByTopic(ownerId: string): Promise<Map<string, number>> {
    return guard('runs.videoCountsByTopic', async () => {
      const rows = await this.mongo.collections.runVideos
        .aggregate<{ _id: string; count: number }>([
          { $match: { ownerId, topicId: { $ne: null } } },
          { $group: { _id: { topicId: '$topicId', videoId: '$videoId' } } },
          { $group: { _id: '$_id.topicId', count: { $sum: 1 } } },
        ])
        .toArray();
      return new Map(rows.map((r) => [r._id, r.count]));
    });
  }

  public async distinctVideosForRuns(runIds: string[]): Promise<number> {
    return guard('runs.distinctVideosForRuns', async () => (await this.mongo.collections.runVideos.distinct('videoId', { runId: { $in: runIds } })).length);
  }

  /** Takes a video out of one user's runs (other users who found it keep it). */
  public async deleteVideoForOwner(ownerId: string, videoId: string): Promise<number> {
    return guard('runs.deleteVideoForOwner', async () => (await this.mongo.collections.runVideos.deleteMany({ ownerId, videoId })).deletedCount);
  }

  private toDomain(doc: RunDoc): Run {
    return Value.Parse(RunSchema, {
      id: doc._id,
      source: doc.source ?? 'topic',
      topicId: doc.topicId ?? null,
      topicName: doc.topicName ?? null,
      startedAt: doc.startedAt.toISOString(),
      finishedAt: doc.finishedAt ? doc.finishedAt.toISOString() : null,
      status: doc.status,
      discoveredCount: doc.discoveredCount,
      shortlistedCount: doc.shortlistedCount,
      emailedCount: doc.emailedCount,
      publishedAfter: doc.publishedAfter ? doc.publishedAfter.toISOString() : null,
      ranker: doc.ranker ?? null,
      rankerNote: doc.rankerNote ?? null,
      htmlPath: doc.htmlPath ?? null,
      error: doc.error ?? null,
    });
  }

  private runVideoToDomain(doc: RunVideoDoc): RunVideo {
    return Value.Parse(RunVideoSchema, {
      runId: doc.runId,
      topicId: doc.topicId ?? null,
      videoId: doc.videoId,
      queryText: doc.queryText,
      ruleScore: doc.ruleScore,
      llmScore: doc.llmScore,
      finalScore: doc.finalScore,
      reason: doc.reason ?? null,
      summary: doc.summary ?? null,
      tags: doc.tags ?? [],
      includedInEmail: doc.includedInEmail,
      rankPosition: doc.rankPosition ?? null,
    });
  }
}
