import { Elysia, t } from 'elysia';
import { eq } from 'drizzle-orm';
import { db } from '../../repository/db.mts';
import { topics } from '../../repository/schema.mts';
import { runTopic } from '../../jobs/run-topic.mts';
import { logger } from '../../config/logger.mts';
import {
  getAllTopics,
  createTopic,
  updateTopic,
  deleteTopic,
  addQuery,
  updateQuery,
  toggleQuery,
  deleteQuery,
} from './topics.service.mts';

export const topicsRouter = new Elysia()
  .get(
    '/topics',
    async () => {
      return getAllTopics();
    },
    { detail: { summary: 'Get all topics with their queries and video counts' } },
  )

  .post(
    '/topics',
    async ({ body }) => {
      return createTopic(body.name);
    },
    {
      body: t.Object({ name: t.String({ minLength: 1 }) }),
      detail: { summary: 'Create a new topic' },
    },
  )

  .post(
    '/topics/:id/search',
    async ({ params, set }) => {
      logger.info({ topicId: params.id }, 'Search request received');
      const topic = await db
        .select()
        .from(topics)
        .where(eq(topics.id, Number(params.id)))
        .then((rows) => rows[0]);
      if (!topic) {
        logger.warn({ topicId: params.id }, 'Topic not found');
        set.status = 404;
        return { error: 'Topic not found' };
      }
      logger.info({ topicId: topic.id, topicName: topic.name }, 'Firing runTopic');
      runTopic(topic.id, topic.name).catch((err: unknown) => {
        logger.error({ topicId: topic.id, err }, 'Search run failed');
      });
      return { started: true, topicId: topic.id };
    },
    {
      params: t.Object({ id: t.String() }),
      detail: { summary: 'Trigger a search run for a topic' },
    },
  )

  .post(
    '/topics/:id/queries',
    async ({ params, body }) => {
      return addQuery(Number(params.id), body.queryText, body.priority);
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        queryText: t.String({ minLength: 1 }),
        priority: t.Number({ minimum: 1 }),
      }),
      detail: { summary: 'Add a query to a topic' },
    },
  )

  .put(
    '/queries/:id',
    async ({ params, body }) => {
      return updateQuery(Number(params.id), body.queryText, body.priority);
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        queryText: t.String({ minLength: 1 }),
        priority: t.Number({ minimum: 1 }),
      }),
      detail: { summary: 'Update a query' },
    },
  )

  .patch(
    '/queries/:id/toggle',
    async ({ params, body }) => {
      return toggleQuery(Number(params.id), body.isActive);
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({ isActive: t.Number() }),
      detail: { summary: 'Toggle query active status' },
    },
  )

  .delete(
    '/queries/:id',
    async ({ params }) => {
      await deleteQuery(Number(params.id));
      return { success: true };
    },
    {
      params: t.Object({ id: t.String() }),
      detail: { summary: 'Delete a query' },
    },
  )

  .patch(
    '/topics/:id',
    async ({ params, body, set }) => {
      if (body.name === undefined && body.isActive === undefined) {
        set.status = 400;
        return { error: 'At least one of name or isActive is required' };
      }
      const updates: { name?: string; isActive?: number } = {};
      if (body.name !== undefined) updates.name = body.name;
      if (body.isActive !== undefined) updates.isActive = body.isActive;
      const updated = await updateTopic(Number(params.id), updates);
      if (!updated) {
        set.status = 404;
        return { error: 'Topic not found' };
      }
      return updated;
    },
    {
      params: t.Object({ id: t.String() }),
      body: t.Object({
        name: t.Optional(t.String({ minLength: 1 })),
        isActive: t.Optional(t.Number({ minimum: 0, maximum: 1 })),
      }),
      detail: { summary: 'Update a topic name or active status' },
    },
  )

  .delete(
    '/topics/:id',
    async ({ params, set }) => {
      const topicId = Number(params.id);
      const deleted = await deleteTopic(topicId);
      if (!deleted) {
        set.status = 404;
        return { error: 'Topic not found' };
      }
      return { success: true, deletedId: topicId };
    },
    {
      params: t.Object({ id: t.String() }),
      detail: { summary: 'Delete a topic and all associated queries, runs, and ratings' },
    },
  );
