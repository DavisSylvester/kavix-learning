import { Elysia, t } from 'elysia';
import type { VideosService } from '../../services/videos.service.mjs';
import type { RatingsService } from '../../services/ratings.service.mjs';
import type { FeedbackService } from '../../services/feedback.service.mjs';
import type { ITokenVerifier } from '../../interfaces/index.mjs';
import { authPlugin } from '../auth.plugin.mjs';

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- Elysia infers the route and macro types from the chain; they feed OpenAPI and handler typing and are not practical to spell out.
export function videosRoutes(svc: VideosService, ratings: RatingsService, feedback: FeedbackService, verifier: ITokenVerifier) {
  return new Elysia({ detail: { tags: ['Videos'] } })
    .use(authPlugin(verifier))
    .get('/videos', ({ query, user }) => svc.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 50,
      date: query.date ?? null,
      englishOnly: query.englishOnly ?? true,
      isShort: query.isShort === undefined ? null : query.isShort,
      topicId: query.topicId ?? null,
      source: query.source ?? null,
      category: query.category ?? null,
      publishedWithinDays: query.publishedWithinDays ?? null,
    }, user.sub), {
      auth: true,
      query: t.Object({
        page: t.Optional(t.Integer({ minimum: 1 })),
        pageSize: t.Optional(t.Integer({ minimum: 1, maximum: 200 })),
        date: t.Optional(t.String({ pattern: '^\\d{4}-\\d{2}-\\d{2}$' })),
        englishOnly: t.Optional(t.Boolean()),
        isShort: t.Optional(t.Boolean()),
        topicId: t.Optional(t.String()),
        source: t.Optional(t.Union([t.Literal('topic'), t.Literal('subscription')])),
        category: t.Optional(t.String()),
        publishedWithinDays: t.Optional(t.Integer({ minimum: 1, maximum: 3650 })),
      }),
      detail: { summary: 'Videos, newest first. Filters: first-seen date, language, Shorts, topic, source, category, max age. Blocked videos/channels and the caller\'s hides are left out; each video carries the caller\'s verdict.' },
    })
    .get('/videos/categories', ({ user }) => svc.categories(user.sub), { auth: true, detail: { summary: "Categories of the caller's videos" } })
    .patch('/videos/:videoId/category', async ({ params, body, user, status }) =>
      (await svc.setCategory(user.sub, params.videoId, body.parentCategory, body.subCategory ?? null)) ? { success: true } : status(404, { error: 'Video not found' }), {
      auth: true,
      body: t.Object({ parentCategory: t.String({ minLength: 1, maxLength: 80 }), subCategory: t.Optional(t.Union([t.String({ maxLength: 80 }), t.Null()])) }),
      detail: { summary: 'Recategorize a video' },
    })
    .patch('/videos/:videoId/short', async ({ params, body, user, status }) =>
      (await svc.setShort(user.sub, params.videoId, body.isShort)) ? { success: true } : status(404, { error: 'Video not found' }), {
      auth: true,
      body: t.Object({ isShort: t.Boolean() }),
      detail: { summary: 'Mark a video as a Short or not' },
    })
    .delete('/videos/:videoId', async ({ params, user, status }) =>
      (await svc.delete(user.sub, params.videoId)) ? { success: true, deletedVideoId: params.videoId } : status(404, { error: 'Video not found' }), {
      auth: true,
      detail: { summary: "Take a video out of the caller's feed, with their ratings, verdicts and queue entry" },
    })
    .post('/ratings', async ({ body, user, status }) => {
      const saved = await ratings.submit(body.videoId, body.rating, body.topicId ?? null, body.feedback ?? null, user.sub);
      if (!saved) return status(404, { error: 'Video not found' });
      const verdict = body.rating >= 4 ? 'up' : body.rating <= 2 ? 'down' : null;
      if (verdict) await feedback.submit(user, { videoId: body.videoId, verdict, topicId: body.topicId ?? null, note: body.feedback ?? null });
      return status(201, saved);
    }, {
      auth: true,
      body: t.Object({
        videoId: t.String({ minLength: 1 }),
        rating: t.Integer({ minimum: 1, maximum: 5 }),
        topicId: t.Optional(t.Union([t.String(), t.Null()])),
        feedback: t.Optional(t.String({ maxLength: 2000 })),
      }),
      detail: { summary: 'Legacy 1-5 star rating (older app builds). 4-5 also records a thumbs-up and 1-2 a thumbs-down.', deprecated: true },
    })
    .get('/videos/:videoId/ratings', ({ params, user }) => ratings.forVideo(user.sub, params.videoId), { auth: true, detail: { summary: "The caller's ratings for a video" } });
}
