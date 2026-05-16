import { eq, sql, desc } from 'drizzle-orm';
import { db } from '../../repository/db.mts';
import {
  topics,
  topicQueries,
  runVideos,
  runs,
  ratings,
  channelPreferences,
  keywordPreferences,
} from '../../repository/schema.mts';

type TopicRow = typeof topics.$inferSelect;
type TopicQueryRow = typeof topicQueries.$inferSelect;

interface LastRunInfo {
  topicId: number;
  status: string;
  finishedAt: string | null;
  startedAt: string;
  discoveredCount: number;
}

interface TopicWithDetails extends TopicRow {
  videoCount: number;
  lastRun: LastRunInfo | null;
  queries: TopicQueryRow[];
}

export interface TopicsCollection {
  data: TopicWithDetails[];
  count: number;
}

export async function getAllTopics(): Promise<TopicsCollection> {
  const allTopics = await db.select().from(topics).orderBy(topics.id);
  const allQueries = await db.select().from(topicQueries).orderBy(topicQueries.priority);
  const videoCounts = await db
    .select({
      topicId: runVideos.topicId,
      count: sql<number>`count(distinct ${runVideos.videoId})`.as('count'),
    })
    .from(runVideos)
    .groupBy(runVideos.topicId);
  const countMap = new Map(videoCounts.map((r) => [r.topicId, r.count]));

  const lastRuns = await db
    .select({
      topicId: runs.topicId,
      status: runs.status,
      finishedAt: runs.finishedAt,
      startedAt: runs.startedAt,
      discoveredCount: runs.discoveredCount,
    })
    .from(runs)
    .orderBy(desc(runs.startedAt));
  const lastRunMap = new Map(
    lastRuns
      .filter((r, i, arr) => arr.findIndex((x) => x.topicId === r.topicId) === i)
      .map((r) => [r.topicId, r]),
  );

  const result = allTopics.map((topic) => ({
    ...topic,
    videoCount: countMap.get(topic.id) ?? 0,
    lastRun: lastRunMap.get(topic.id) ?? null,
    queries: allQueries.filter((q) => q.topicId === topic.id),
  }));
  return { data: result, count: result.length };
}

export async function createTopic(name: string): Promise<TopicRow> {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const [topic] = await db
    .insert(topics)
    .values({ name: name.trim(), slug, isActive: 1 })
    .returning();
  if (!topic) {
    throw new Error('Insert failed: no row returned');
  }
  return topic;
}

export async function updateTopic(
  id: number,
  updates: { name?: string; isActive?: number },
): Promise<TopicRow | null> {
  const existing = await db
    .select()
    .from(topics)
    .where(eq(topics.id, id))
    .then((rows) => rows[0]);
  if (!existing) {
    return null;
  }
  const [updated] = await db
    .update(topics)
    .set(updates)
    .where(eq(topics.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteTopic(id: number): Promise<boolean> {
  const existing = await db
    .select({ id: topics.id })
    .from(topics)
    .where(eq(topics.id, id))
    .limit(1)
    .then((rows) => rows[0]);

  if (!existing) {
    return false;
  }

  // Cascade delete: run_videos → ratings → channel_preferences → keyword_preferences → runs → topic_queries → topics
  db.transaction((tx) => {
    const topicRuns = tx
      .select({ id: runs.id })
      .from(runs)
      .where(eq(runs.topicId, id))
      .all();

    for (const run of topicRuns) {
      tx.delete(runVideos).where(eq(runVideos.runId, run.id)).run();
    }

    tx.delete(ratings).where(eq(ratings.topicId, id)).run();
    tx.delete(channelPreferences).where(eq(channelPreferences.topicId, id)).run();
    tx.delete(keywordPreferences).where(eq(keywordPreferences.topicId, id)).run();
    tx.delete(runs).where(eq(runs.topicId, id)).run();
    tx.delete(topicQueries).where(eq(topicQueries.topicId, id)).run();
    tx.delete(topics).where(eq(topics.id, id)).run();
  });

  return true;
}

export async function addQuery(
  topicId: number,
  queryText: string,
  priority: number,
): Promise<TopicQueryRow> {
  const [query] = await db
    .insert(topicQueries)
    .values({
      topicId,
      queryText,
      priority,
      isActive: 1,
    })
    .returning();
  if (!query) {
    throw new Error('Insert failed: no row returned');
  }
  return query;
}

export async function updateQuery(
  id: number,
  queryText: string,
  priority: number,
): Promise<TopicQueryRow | null> {
  const [query] = await db
    .update(topicQueries)
    .set({ queryText, priority })
    .where(eq(topicQueries.id, id))
    .returning();
  return query ?? null;
}

export async function toggleQuery(
  id: number,
  isActive: number,
): Promise<TopicQueryRow | null> {
  const [query] = await db
    .update(topicQueries)
    .set({ isActive })
    .where(eq(topicQueries.id, id))
    .returning();
  return query ?? null;
}

export async function deleteQuery(id: number): Promise<void> {
  await db.delete(topicQueries).where(eq(topicQueries.id, id));
}
