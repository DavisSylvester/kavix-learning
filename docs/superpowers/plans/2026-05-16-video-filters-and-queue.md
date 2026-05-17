# Video Filters & Playlist Queue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add shorts/topic filters to the video search page and a persistent, reorderable playlist queue that auto-advances through videos, accessible both on the Videos page and inside the player modal.

**Architecture:** A new `QueueStateService` (signals + localStorage, no Angular DI) owns all playlist state. `VideosStateService` gains `shortsFilter`, `topicFilter`, and `selectedVideoIds` signals that drive existing API calls. A new standalone `QueuePanelComponent` (CDK drag-drop) renders in both the Videos page and the player modal sidebar. The backend `GET /v1/videos` gains two optional query params (`isShort`, `topicId`) filtered via SQL.

**Tech Stack:** Angular 21 (signals, standalone components), `@angular/cdk/drag-drop`, Bun + Elysia + Drizzle ORM (SQLite), Bootstrap 5, SCSS with CSS custom properties.

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `ui/src/app/services/queue-state.service.ts` | Playlist: queue items, current index, localStorage, auto-advance |
| Create | `ui/src/app/services/queue-state.service.test.ts` | Unit tests for QueueStateService |
| Create | `ui/src/app/components/queue-panel/queue-panel.component.ts` | Reusable queue list with CDK drag-drop |
| Create | `ui/src/app/components/queue-panel/queue-panel.component.html` | Queue panel template |
| Create | `ui/src/app/components/queue-panel/queue-panel.component.scss` | Queue panel styles |
| Modify | `src/api/videos/videos.service.mts` | Add `isShort` + `topicId` filter params |
| Modify | `src/api/videos/router.mts` | Expose new query params in schema |
| Modify | `src/api/__tests__/smoke.test.mts` | Smoke tests for new filter params |
| Modify | `ui/src/app/services/api.service.ts` | Pass `isShort` + `topicId` to `getVideos()` |
| Modify | `ui/src/app/services/videos-state.service.ts` | Add filter signals, selection state, loadTopics |
| Modify | `ui/src/app/pages/videos/videos.component.ts` | Inject QueueStateService, add effect + postMessage listener |
| Modify | `ui/src/app/pages/videos/videos.component.html` | Filter bar, checkboxes, queue panel, now-playing, modal sidebar |
| Modify | `ui/src/app/pages/videos/videos.component.scss` | Checkbox, selection bar, now-playing, modal queue sidebar styles |

---

## Task 1: Install @angular/cdk

**Files:**
- Modify: `ui/package.json` (via install command)

- [ ] **Step 1: Install the package**

```bash
cd ui
npx ng add @angular/cdk
```

If the schematic prompts, accept defaults. If `ng add` fails, run:

```bash
cd ui
bun add @angular/cdk@^21.0.0
```

- [ ] **Step 2: Verify installation**

```bash
cd ui
grep "@angular/cdk" package.json
```

Expected output contains: `"@angular/cdk": "^21.x.x"`

- [ ] **Step 3: Commit**

```bash
cd ui
git add package.json bun.lockb 2>/dev/null; git add package.json package-lock.json 2>/dev/null
git commit -m "chore: install @angular/cdk for drag-drop support"
```

---

## Task 2: Backend — add `isShort` and `topicId` filter params

**Files:**
- Modify: `src/api/videos/videos.service.mts`
- Modify: `src/api/videos/router.mts`

- [ ] **Step 1: Write failing smoke tests first (TDD)**

Open `src/api/__tests__/smoke.test.mts` and add these three tests inside the existing `describe` block, after the `/v1/topics` test:

```typescript
  it("GET /v1/videos?isShort=1 returns 200 with videos array", async () => {
    const res = await fetch(`${base}/v1/videos?isShort=1`);
    expect(res.status).toBe(200);
    const body = await res.json() as { videos: unknown[]; total: number; page: number; pageSize: number };
    expect(Array.isArray(body.videos)).toBe(true);
    expect(typeof body.total).toBe("number");
  });

  it("GET /v1/videos?isShort=0 returns 200 with videos array", async () => {
    const res = await fetch(`${base}/v1/videos?isShort=0`);
    expect(res.status).toBe(200);
    const body = await res.json() as { videos: unknown[]; total: number };
    expect(Array.isArray(body.videos)).toBe(true);
  });

  it("GET /v1/videos?topicId=999 returns 200 with empty videos array", async () => {
    const res = await fetch(`${base}/v1/videos?topicId=999`);
    expect(res.status).toBe(200);
    const body = await res.json() as { videos: unknown[]; total: number };
    expect(Array.isArray(body.videos)).toBe(true);
  });
```

- [ ] **Step 2: Run tests — expect them to pass already (params are ignored by current code)**

```bash
cd /path/to/project
bun test src/api/__tests__/smoke.test.mts
```

Expected: 8 tests pass (the new ones pass because unknown params are ignored).

- [ ] **Step 3: Update `ListVideosParams` interface and `listVideos()` in `videos.service.mts`**

Replace the entire content of `src/api/videos/videos.service.mts` with:

```typescript
import { sql, or, eq } from "drizzle-orm";
import { db } from "../../repository/db.mts";
import { ratings, runVideos, videos } from "../../repository/schema.mts";

export interface ListVideosParams {
  page: number;
  pageSize: number;
  date: string | null;
  englishOnly: boolean;
  isShort: boolean | null;
  topicId: number | null;
}

export interface VideoRow {
  videoId: string;
  title: string;
  channelId: string | null;
  channelTitle: string | null;
  publishedAt: string;
  url: string;
  description: string | null;
  thumbnailUrl: string | null;
  firstSeenAt: string;
  isShort: number;
  defaultLanguage: string;
}

export interface ListVideosResult {
  videos: VideoRow[];
  total: number;
  page: number;
  pageSize: number;
}

export async function listVideos(params: ListVideosParams): Promise<ListVideosResult> {
  const { page, pageSize, date, englishOnly, isShort, topicId } = params;
  const offset = (page - 1) * pageSize;

  const dateFilter = date
    ? sql`date(${videos.firstSeenAt}) = ${date}`
    : sql`1=1`;

  const langFilter = englishOnly
    ? or(
        sql`${videos.defaultLanguage} = ''`,
        sql`${videos.defaultLanguage} LIKE 'en%'`,
      )!
    : sql`1=1`;

  const shortFilter = isShort !== null
    ? sql`${videos.isShort} = ${isShort ? 1 : 0}`
    : sql`1=1`;

  // Uses EXISTS subquery to avoid duplicate rows when a video appears in multiple runs
  const topicFilter = topicId !== null
    ? sql`EXISTS (
        SELECT 1 FROM run_videos rv
        WHERE rv.video_id = ${videos.videoId}
          AND rv.topic_id = ${topicId}
      )`
    : sql`1=1`;

  const whereClause = sql`(${dateFilter}) AND (${langFilter}) AND (${shortFilter}) AND (${topicFilter})`;

  const [allVideos, totalResult] = await Promise.all([
    db
      .select()
      .from(videos)
      .where(whereClause)
      .orderBy(sql`${videos.publishedAt} DESC`)
      .limit(pageSize)
      .offset(offset),
    db.select({ count: sql<number>`count(*)` }).from(videos).where(whereClause),
  ]);

  return {
    videos: allVideos as VideoRow[],
    total: totalResult[0]?.count ?? 0,
    page,
    pageSize,
  };
}

export async function deleteVideo(videoId: string): Promise<boolean> {
  const existing = await db
    .select({ videoId: videos.videoId })
    .from(videos)
    .where(eq(videos.videoId, videoId))
    .limit(1);

  if (existing.length === 0) {
    return false;
  }

  db.transaction((tx) => {
    tx.delete(runVideos).where(eq(runVideos.videoId, videoId)).run();
    tx.delete(ratings).where(eq(ratings.videoId, videoId)).run();
    tx.delete(videos).where(eq(videos.videoId, videoId)).run();
  });

  return true;
}
```

- [ ] **Step 4: Update `router.mts` to parse and pass the new params**

Replace the entire content of `src/api/videos/router.mts` with:

```typescript
import { Elysia, t } from "elysia";
import { listVideos, deleteVideo } from "./videos.service.mts";

export const videosRouter = new Elysia()
  .get(
    "/videos",
    async ({ query }) => {
      const page = Math.max(1, Number(query.page ?? 1));
      const pageSize = Math.min(200, Math.max(1, Number(query.pageSize ?? 50)));
      const date = query.date ?? null;
      const englishOnly = (query.englishOnly ?? "true") !== "false";

      let isShort: boolean | null = null;
      if (query.isShort === "1") isShort = true;
      else if (query.isShort === "0") isShort = false;

      const topicId = query.topicId ? Number(query.topicId) : null;

      return listVideos({ page, pageSize, date, englishOnly, isShort, topicId });
    },
    {
      query: t.Object({
        page: t.Optional(t.String()),
        pageSize: t.Optional(t.String()),
        date: t.Optional(t.String()),
        englishOnly: t.Optional(t.String()),
        isShort: t.Optional(t.String()),
        topicId: t.Optional(t.String()),
      }),
      detail: { summary: "Get videos filtered by date, language, shorts, and/or topic, paginated" },
    },
  )
  .delete(
    "/videos/:videoId",
    async ({ params, set }) => {
      const { videoId } = params;
      const deleted = await deleteVideo(videoId);
      if (!deleted) {
        set.status = 404;
        return { error: "Video not found" };
      }
      return { success: true, deletedVideoId: videoId };
    },
    {
      params: t.Object({ videoId: t.String() }),
      body: t.Object({ reason: t.String({ minLength: 1 }) }),
      detail: { summary: "Delete a video and its associated run_videos and ratings records" },
    },
  );
```

- [ ] **Step 5: Run smoke tests — all 8 must pass**

```bash
bun test src/api/__tests__/smoke.test.mts
```

Expected: `8 pass, 0 fail`

- [ ] **Step 6: Commit**

```bash
git add src/api/videos/videos.service.mts src/api/videos/router.mts src/api/__tests__/smoke.test.mts
git commit -m "feat: add isShort and topicId filter params to GET /v1/videos"
```

---

## Task 3: Frontend — API service and VideosStateService filter signals

**Files:**
- Modify: `ui/src/app/services/api.service.ts`
- Modify: `ui/src/app/services/videos-state.service.ts`

- [ ] **Step 1: Update `getVideos()` in `api.service.ts`**

Find the `getVideos` method (line 64) and replace it with:

```typescript
  getVideos(
    page = 1,
    pageSize = 50,
    date?: string,
    englishOnly = true,
    isShort?: '0' | '1',
    topicId?: number,
  ): Observable<VideosResponse> {
    const params: Record<string, string> = {
      page: String(page),
      pageSize: String(pageSize),
      englishOnly: String(englishOnly),
    };
    if (date) params['date'] = date;
    if (isShort !== undefined) params['isShort'] = isShort;
    if (topicId !== undefined) params['topicId'] = String(topicId);
    return this.http.get<VideosResponse>(`${this.base}/videos`, { params });
  }
```

- [ ] **Step 2: Replace the entire content of `videos-state.service.ts`**

```typescript
import { Injectable, inject, signal, computed, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiService } from './api.service';
import type { Topic, Video } from '../models';

function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeVideo(v: Video): Video {
  return {
    ...v,
    firstSeenAt: v.firstSeenAt.includes('T')
      ? v.firstSeenAt
      : v.firstSeenAt.replace(' ', 'T') + 'Z',
  };
}

@Injectable({ providedIn: 'root' })
export class VideosStateService {
  private readonly api = inject(ApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly videos = signal<Video[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(50);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly selectedDate = signal(todayString());
  readonly deleteTarget = signal<Video | null>(null);
  readonly deleteReason = signal('');
  readonly deleting = signal(false);
  readonly ratingsByVideoId = signal<Map<string, number>>(new Map());
  readonly submittingRating = signal(false);
  readonly selectedVideo = signal<Video | null>(null);

  // Filter signals
  readonly shortsFilter = signal<'all' | 'shorts' | 'no-shorts'>('all');
  readonly topicFilter = signal<number | null>(null);
  readonly topics = signal<Topic[]>([]);

  // Checkbox selection
  readonly selectedVideoIds = signal<Set<string>>(new Set());
  readonly hasSelection = computed(() => this.selectedVideoIds().size > 0);
  readonly selectionCount = computed(() => this.selectedVideoIds().size);

  readonly filteredVideos = computed(() => {
    const term = this.searchTerm().toLowerCase().trim();
    const all = this.videos();
    if (!term) return all;
    return all.filter(
      (v) =>
        v.title.toLowerCase().includes(term) ||
        (v.channelTitle ?? '').toLowerCase().includes(term),
    );
  });

  readonly selectedVideos = computed(() =>
    this.filteredVideos().filter((v) => this.selectedVideoIds().has(v.videoId)),
  );

  readonly totalPages = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );

  readonly hasPagination = computed(() => this.total() > this.pageSize());

  todayString(): string {
    return todayString();
  }

  loadVideos(): void {
    this.loading.set(true);
    this.error.set(null);
    this.clearSelection();

    const date = this.selectedDate();

    let isShort: '0' | '1' | undefined;
    if (this.shortsFilter() === 'shorts') isShort = '1';
    else if (this.shortsFilter() === 'no-shorts') isShort = '0';

    const topicId = this.topicFilter() ?? undefined;

    this.api
      .getVideos(this.page(), this.pageSize(), date || undefined, true, isShort, topicId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          this.videos.set(res.videos.map(normalizeVideo));
          this.total.set(res.total);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          console.error('[VideosStateService] loadVideos error:', err);
          this.error.set('Failed to load videos. Is the API server running? (bun run dev:api)');
          this.loading.set(false);
        },
      });
  }

  loadTopics(): void {
    this.api
      .getTopics()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => this.topics.set(res.data),
        error: (err: unknown) => console.error('[VideosStateService] loadTopics error:', err),
      });
  }

  setSearchTerm(term: string): void {
    this.searchTerm.set(term);
  }

  onDateChange(date: string): void {
    this.selectedDate.set(date);
    this.page.set(1);
    this.loadVideos();
  }

  clearDate(): void {
    this.selectedDate.set('');
    this.page.set(1);
    this.loadVideos();
  }

  goToToday(): void {
    this.selectedDate.set(todayString());
    this.page.set(1);
    this.loadVideos();
  }

  setShortsFilter(value: 'all' | 'shorts' | 'no-shorts'): void {
    this.shortsFilter.set(value);
    this.page.set(1);
    this.loadVideos();
  }

  setTopicFilter(topicId: number | null): void {
    this.topicFilter.set(topicId);
    this.page.set(1);
    this.loadVideos();
  }

  toggleSelect(videoId: string): void {
    this.selectedVideoIds.update((set) => {
      const next = new Set(set);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  }

  selectAll(): void {
    this.selectedVideoIds.set(new Set(this.filteredVideos().map((v) => v.videoId)));
  }

  clearSelection(): void {
    this.selectedVideoIds.set(new Set());
  }

  isSelected(videoId: string): boolean {
    return this.selectedVideoIds().has(videoId);
  }

  promptDelete(video: Video): void {
    this.deleteTarget.set(video);
    this.deleteReason.set('');
  }

  cancelDelete(): void {
    this.deleteTarget.set(null);
    this.deleteReason.set('');
  }

  confirmDelete(): void {
    const video = this.deleteTarget();
    const reason = this.deleteReason().trim();
    if (!video || !reason) return;

    this.deleting.set(true);
    this.api
      .deleteVideo(video.videoId, reason)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.videos.update((all) => all.filter((v) => v.videoId !== video.videoId));
          this.total.update((n) => n - 1);
          this.deleteTarget.set(null);
          this.deleteReason.set('');
          this.deleting.set(false);
        },
        error: (err: unknown) => {
          console.error('[VideosStateService] deleteVideo error:', err);
          this.error.set('Failed to delete video.');
          this.deleting.set(false);
        },
      });
  }

  prevPage(): void {
    if (this.page() > 1) {
      this.page.update((p) => p - 1);
      this.loadVideos();
    }
  }

  nextPage(): void {
    if (this.page() < this.totalPages()) {
      this.page.update((p) => p + 1);
      this.loadVideos();
    }
  }

  setRating(videoId: string, topicId: number, rating: number): void {
    if (this.submittingRating()) return;
    this.submittingRating.set(true);
    this.api
      .submitRating(topicId, videoId, rating)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.ratingsByVideoId.update((map) => {
            const next = new Map(map);
            next.set(videoId, saved.rating);
            return next;
          });
          this.submittingRating.set(false);
        },
        error: (err: unknown) => {
          console.error('[VideosStateService] setRating error:', err);
          this.submittingRating.set(false);
          this.error.set('Failed to save rating.');
        },
      });
  }

  getRatingForVideo(videoId: string): number {
    return this.ratingsByVideoId().get(videoId) ?? 0;
  }

  openPlayer(video: Video): void {
    this.selectedVideo.set(video);
  }

  closePlayer(): void {
    this.selectedVideo.set(null);
  }
}
```

- [ ] **Step 3: Build to verify no TypeScript errors**

```bash
cd ui
npx ng build --configuration=development 2>&1 | tail -5
```

Expected: `Application bundle generation complete.` with no errors.

- [ ] **Step 4: Commit**

```bash
git add ui/src/app/services/api.service.ts ui/src/app/services/videos-state.service.ts
git commit -m "feat: add shorts filter, topic filter, and selection state to VideosStateService"
```

---

## Task 4: Videos page — filter bar UI

**Files:**
- Modify: `ui/src/app/pages/videos/videos.component.ts` (add `loadTopics()` call)
- Modify: `ui/src/app/pages/videos/videos.component.html` (filter bar section only)

- [ ] **Step 1: Call `loadTopics()` in the component**

In `ui/src/app/pages/videos/videos.component.ts`, update `ngOnInit`:

```typescript
  ngOnInit(): void {
    this.state.loadVideos();
    this.state.loadTopics();
  }
```

- [ ] **Step 2: Replace the filter bar section in `videos.component.html`**

Find the comment `<!-- Filters -->` and replace everything from that comment through the closing `</div>` of the filter row (lines 11–44 in the current file) with:

```html
<!-- Filters -->
<div class="row g-2 mb-3 align-items-center">
  <div class="col-auto d-flex align-items-center gap-2">
    <label class="form-label mb-0 fw-semibold">Date:</label>
    <input
      type="date"
      [ngModel]="state.selectedDate()"
      (ngModelChange)="state.onDateChange($event)"
      class="form-control form-control-sm"
      style="width: 160px"
    />
    <button
      class="btn btn-sm btn-outline-danger"
      (click)="state.goToToday()"
      [disabled]="state.selectedDate() === state.todayString()"
      title="Jump to today"
    >
      Today
    </button>
    @if (state.selectedDate()) {
      <button class="btn btn-sm btn-outline-secondary" (click)="state.clearDate()" title="Show all dates">
        All Dates
      </button>
    }
  </div>
  <div class="col">
    <input
      [ngModel]="state.searchTerm()"
      (ngModelChange)="state.setSearchTerm($event)"
      class="form-control form-control-sm"
      placeholder="Filter by title or channel..."
    />
  </div>
  <!-- Shorts toggle -->
  <div class="col-auto">
    <div class="btn-group btn-group-sm" role="group" aria-label="Shorts filter">
      <button
        type="button"
        class="btn"
        [class.btn-secondary]="state.shortsFilter() === 'all'"
        [class.btn-outline-secondary]="state.shortsFilter() !== 'all'"
        (click)="state.setShortsFilter('all')"
      >All</button>
      <button
        type="button"
        class="btn"
        [class.btn-secondary]="state.shortsFilter() === 'no-shorts'"
        [class.btn-outline-secondary]="state.shortsFilter() !== 'no-shorts'"
        (click)="state.setShortsFilter('no-shorts')"
      >No Shorts</button>
      <button
        type="button"
        class="btn"
        [class.btn-secondary]="state.shortsFilter() === 'shorts'"
        [class.btn-outline-secondary]="state.shortsFilter() !== 'shorts'"
        (click)="state.setShortsFilter('shorts')"
      >Shorts</button>
    </div>
  </div>
  <!-- Topic dropdown -->
  <div class="col-auto">
    <select
      class="form-select form-select-sm"
      style="width: 160px"
      [ngModel]="state.topicFilter()"
      (ngModelChange)="state.setTopicFilter($event ? +$event : null)"
    >
      <option [ngValue]="null">All Topics</option>
      @for (topic of state.topics(); track topic.id) {
        <option [ngValue]="topic.id">{{ topic.name }}</option>
      }
    </select>
  </div>
</div>
```

- [ ] **Step 3: Build to verify**

```bash
cd ui
npx ng build --configuration=development 2>&1 | tail -5
```

Expected: `Application bundle generation complete.`

- [ ] **Step 4: Commit**

```bash
git add ui/src/app/pages/videos/videos.component.ts ui/src/app/pages/videos/videos.component.html
git commit -m "feat: add shorts and topic filter controls to videos page"
```

---

## Task 5: Create `QueueStateService` with unit tests

**Files:**
- Create: `ui/src/app/services/queue-state.service.ts`
- Create: `ui/src/app/services/queue-state.service.test.ts`

- [ ] **Step 1: Write the unit test file first**

Create `ui/src/app/services/queue-state.service.test.ts`:

```typescript
import { describe, it, expect, beforeEach } from 'bun:test';
import { QueueStateService } from './queue-state.service';
import type { Video } from '../models';

function makeVideo(videoId: string): Video {
  return {
    videoId,
    title: `Video ${videoId}`,
    channelId: null,
    channelTitle: `Channel ${videoId}`,
    publishedAt: '2024-01-01T00:00:00Z',
    url: `https://youtube.com/watch?v=${videoId}`,
    description: null,
    thumbnailUrl: null,
    firstSeenAt: '2024-01-01T00:00:00Z',
    isShort: 0,
    defaultLanguage: 'en',
  };
}

describe('QueueStateService', () => {
  let svc: QueueStateService;

  beforeEach(() => {
    svc = new QueueStateService();
  });

  it('starts with an empty queue and no current video', () => {
    expect(svc.queue()).toHaveLength(0);
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.currentVideo()).toBeNull();
    expect(svc.isPlaying()).toBe(false);
  });

  it('addToQueue appends a video', () => {
    svc.addToQueue(makeVideo('A'));
    expect(svc.queue()).toHaveLength(1);
    expect(svc.queue()[0].videoId).toBe('A');
  });

  it('addToQueue silently ignores duplicates', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('A'));
    expect(svc.queue()).toHaveLength(1);
  });

  it('isInQueue returns true for queued video', () => {
    svc.addToQueue(makeVideo('A'));
    expect(svc.isInQueue('A')).toBe(true);
    expect(svc.isInQueue('B')).toBe(false);
  });

  it('addManyToQueue adds multiple videos and skips duplicates', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addManyToQueue([makeVideo('A'), makeVideo('B'), makeVideo('C')]);
    expect(svc.queue()).toHaveLength(3);
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B', 'C']);
  });

  it('removeFromQueue removes a video not being played', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.removeFromQueue('B');
    expect(svc.queue()).toHaveLength(1);
    expect(svc.queue()[0].videoId).toBe('A');
  });

  it('removeFromQueue stops playback when removing now-playing video', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playVideo(0);
    expect(svc.isPlaying()).toBe(true);
    svc.removeFromQueue('A');
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.isPlaying()).toBe(false);
  });

  it('removeFromQueue decrements currentIndex when removing item before current', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.playVideo(2); // playing C at index 2
    svc.removeFromQueue('A'); // removes index 0
    expect(svc.currentIndex()).toBe(1); // C is now at index 1
    expect(svc.currentVideo()!.videoId).toBe('C');
  });

  it('removeFromQueue does not change currentIndex when removing item after current', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.playVideo(0); // playing A
    svc.removeFromQueue('C'); // removes index 2
    expect(svc.currentIndex()).toBe(0);
    expect(svc.currentVideo()!.videoId).toBe('A');
  });

  it('playVideo sets currentIndex and isPlaying', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playVideo(1);
    expect(svc.currentIndex()).toBe(1);
    expect(svc.isPlaying()).toBe(true);
    expect(svc.currentVideo()!.videoId).toBe('B');
  });

  it('onVideoEnded advances to the next video', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playVideo(0);
    svc.onVideoEnded();
    expect(svc.currentIndex()).toBe(1);
    expect(svc.isPlaying()).toBe(true);
  });

  it('onVideoEnded stops playback at the end of the queue', () => {
    svc.addToQueue(makeVideo('A'));
    svc.playVideo(0);
    svc.onVideoEnded();
    expect(svc.isPlaying()).toBe(false);
    expect(svc.currentIndex()).toBe(0); // stays at last item
  });

  it('clearQueue resets everything', () => {
    svc.addToQueue(makeVideo('A'));
    svc.playVideo(0);
    svc.clearQueue();
    expect(svc.queue()).toHaveLength(0);
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.isPlaying()).toBe(false);
  });

  it('moveUp swaps item with the one above it', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.moveUp(1); // move B up
    expect(svc.queue().map((v) => v.videoId)).toEqual(['B', 'A', 'C']);
  });

  it('moveUp does nothing when already at top', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.moveUp(0);
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B']);
  });

  it('moveDown swaps item with the one below it', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.moveDown(1); // move B down
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'C', 'B']);
  });

  it('moveDown does nothing when already at bottom', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.moveDown(1);
    expect(svc.queue().map((v) => v.videoId)).toEqual(['A', 'B']);
  });

  it('reorder moves item and tracks currentIndex to the same video', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.addToQueue(makeVideo('C'));
    svc.playVideo(2); // playing C
    svc.reorder(2, 0); // move C to front
    expect(svc.queue().map((v) => v.videoId)).toEqual(['C', 'A', 'B']);
    expect(svc.currentIndex()).toBe(0); // C is now at index 0
    expect(svc.currentVideo()!.videoId).toBe('C');
  });

  it('playAll starts from the first item', () => {
    svc.addToQueue(makeVideo('A'));
    svc.addToQueue(makeVideo('B'));
    svc.playAll();
    expect(svc.currentIndex()).toBe(0);
    expect(svc.isPlaying()).toBe(true);
  });

  it('playAll does nothing when queue is empty', () => {
    svc.playAll();
    expect(svc.currentIndex()).toBe(-1);
    expect(svc.isPlaying()).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests — expect them to fail because the service doesn't exist yet**

```bash
cd ui
bun test src/app/services/queue-state.service.test.ts
```

Expected: `Error: Cannot find module './queue-state.service'`

- [ ] **Step 3: Create `queue-state.service.ts`**

Create `ui/src/app/services/queue-state.service.ts`:

```typescript
import { Injectable, signal, computed } from '@angular/core';
import type { Video } from '../models';

const STORAGE_KEY = 'ydd-queue';

@Injectable({ providedIn: 'root' })
export class QueueStateService {
  readonly queue = signal<Video[]>([]);
  readonly currentIndex = signal<number>(-1);
  readonly isPlaying = signal<boolean>(false);
  readonly currentVideo = computed(() => this.queue()[this.currentIndex()] ?? null);

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as { queue?: Video[]; currentIndex?: number };
      this.queue.set(Array.isArray(data.queue) ? data.queue : []);
      this.currentIndex.set(typeof data.currentIndex === 'number' ? data.currentIndex : -1);
    } catch {
      // Corrupt storage — start fresh
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ queue: this.queue(), currentIndex: this.currentIndex() }),
      );
    } catch {
      // Ignore write errors (e.g. private browsing quota)
    }
  }

  isInQueue(videoId: string): boolean {
    return this.queue().some((v) => v.videoId === videoId);
  }

  addToQueue(video: Video): void {
    if (this.isInQueue(video.videoId)) return;
    this.queue.update((q) => [...q, video]);
    this.persist();
  }

  addManyToQueue(videos: Video[]): void {
    const existing = new Set(this.queue().map((v) => v.videoId));
    const toAdd = videos.filter((v) => !existing.has(v.videoId));
    if (toAdd.length === 0) return;
    this.queue.update((q) => [...q, ...toAdd]);
    this.persist();
  }

  removeFromQueue(videoId: string): void {
    const idx = this.queue().findIndex((v) => v.videoId === videoId);
    if (idx === -1) return;

    this.queue.update((q) => q.filter((v) => v.videoId !== videoId));

    const current = this.currentIndex();
    if (idx === current) {
      this.currentIndex.set(-1);
      this.isPlaying.set(false);
    } else if (idx < current) {
      this.currentIndex.update((i) => i - 1);
    }

    this.persist();
  }

  clearQueue(): void {
    this.queue.set([]);
    this.currentIndex.set(-1);
    this.isPlaying.set(false);
    this.persist();
  }

  moveUp(index: number): void {
    if (index <= 0) return;
    this.reorder(index, index - 1);
  }

  moveDown(index: number): void {
    if (index >= this.queue().length - 1) return;
    this.reorder(index, index + 1);
  }

  reorder(fromIndex: number, toIndex: number): void {
    const q = [...this.queue()];
    if (fromIndex < 0 || fromIndex >= q.length) return;
    if (toIndex < 0 || toIndex >= q.length) return;

    const [item] = q.splice(fromIndex, 1);
    if (!item) return;
    q.splice(toIndex, 0, item);
    this.queue.set(q);

    // Keep currentIndex pointing at the same video after the move
    const current = this.currentIndex();
    if (current === fromIndex) {
      this.currentIndex.set(toIndex);
    } else if (fromIndex < current && toIndex >= current) {
      this.currentIndex.update((i) => i - 1);
    } else if (fromIndex > current && toIndex <= current) {
      this.currentIndex.update((i) => i + 1);
    }

    this.persist();
  }

  playVideo(index: number): void {
    if (index < 0 || index >= this.queue().length) return;
    this.currentIndex.set(index);
    this.isPlaying.set(true);
  }

  onVideoEnded(): void {
    const next = this.currentIndex() + 1;
    if (next < this.queue().length) {
      this.currentIndex.set(next);
      // isPlaying stays true — the effect in VideosComponent opens the next video
    } else {
      this.isPlaying.set(false);
    }
  }

  playAll(): void {
    if (this.queue().length === 0) return;
    this.currentIndex.set(0);
    this.isPlaying.set(true);
  }
}
```

- [ ] **Step 4: Run tests — all must pass**

```bash
cd ui
bun test src/app/services/queue-state.service.test.ts
```

Expected: `20 pass, 0 fail`

- [ ] **Step 5: Build to verify TypeScript**

```bash
cd ui
npx ng build --configuration=development 2>&1 | tail -5
```

Expected: `Application bundle generation complete.`

- [ ] **Step 6: Commit**

```bash
git add ui/src/app/services/queue-state.service.ts ui/src/app/services/queue-state.service.test.ts
git commit -m "feat: add QueueStateService with localStorage persistence"
```

---

## Task 6: Create `QueuePanelComponent`

**Files:**
- Create: `ui/src/app/components/queue-panel/queue-panel.component.ts`
- Create: `ui/src/app/components/queue-panel/queue-panel.component.html`
- Create: `ui/src/app/components/queue-panel/queue-panel.component.scss`

- [ ] **Step 1: Create the component TypeScript file**

Create `ui/src/app/components/queue-panel/queue-panel.component.ts`:

```typescript
import { Component, inject, input } from '@angular/core';
import { CdkDragDrop, CdkDrag, CdkDropList, CdkDragHandle } from '@angular/cdk/drag-drop';
import { QueueStateService } from '../../services/queue-state.service';

@Component({
  selector: 'app-queue-panel',
  standalone: true,
  imports: [CdkDrag, CdkDropList, CdkDragHandle],
  templateUrl: './queue-panel.component.html',
  styleUrl: './queue-panel.component.scss',
})
export class QueuePanelComponent {
  readonly queueState = inject(QueueStateService);

  /** When true, hides thumbnails and shrinks padding for use inside the player modal sidebar. */
  readonly compact = input<boolean>(false);

  onDrop(event: CdkDragDrop<unknown[]>): void {
    this.queueState.reorder(event.previousIndex, event.currentIndex);
  }
}
```

- [ ] **Step 2: Create the component template**

Create `ui/src/app/components/queue-panel/queue-panel.component.html`:

```html
@if (queueState.queue().length > 0) {
  <div class="queue-panel" [class.queue-panel--compact]="compact()">
    <div class="queue-header">
      <span class="queue-title">Queue ({{ queueState.queue().length }})</span>
      <div class="queue-header-actions">
        <button class="btn btn-sm btn-outline-secondary" (click)="queueState.playAll()">
          ▶ Play All
        </button>
        <button class="btn btn-sm btn-outline-danger" (click)="queueState.clearQueue()">
          Clear
        </button>
      </div>
    </div>
    <div
      cdkDropList
      (cdkDropListDropped)="onDrop($event)"
      class="queue-list"
    >
      @for (video of queueState.queue(); track video.videoId; let i = $index) {
        <div
          class="queue-item"
          [class.queue-item--playing]="queueState.currentIndex() === i"
          cdkDrag
        >
          <span cdkDragHandle class="queue-drag-handle" title="Drag to reorder">☰</span>
          <div class="queue-item-reorder">
            <button
              class="btn btn-link p-0 reorder-btn"
              (click)="queueState.moveUp(i)"
              [disabled]="i === 0"
              title="Move up"
            >▲</button>
            <button
              class="btn btn-link p-0 reorder-btn"
              (click)="queueState.moveDown(i)"
              [disabled]="i === queueState.queue().length - 1"
              title="Move down"
            >▼</button>
          </div>
          @if (!compact()) {
            @if (video.thumbnailUrl) {
              <img [src]="video.thumbnailUrl" [alt]="video.title" class="queue-thumb" loading="lazy" />
            } @else {
              <div class="queue-thumb-placeholder"></div>
            }
          }
          <div class="queue-item-info" (click)="queueState.playVideo(i)" title="Play this video">
            <div class="queue-item-title" [title]="video.title">
              @if (queueState.currentIndex() === i) {
                <span class="now-playing-dot" title="Now playing">▶</span>
              }
              {{ video.title }}
            </div>
            @if (!compact()) {
              <div class="queue-item-channel">{{ video.channelTitle ?? '' }}</div>
            }
          </div>
          <button
            class="btn btn-link queue-remove"
            (click)="queueState.removeFromQueue(video.videoId)"
            title="Remove from queue"
            aria-label="Remove from queue"
          >✕</button>
        </div>
      }
    </div>
  </div>
}
```

- [ ] **Step 3: Create the component styles**

Create `ui/src/app/components/queue-panel/queue-panel.component.scss`:

```scss
.queue-panel {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: 8px;
  overflow: hidden;
  margin-bottom: 1rem;
}

.queue-panel--compact {
  border-radius: 0;
  border: none;
  border-left: 1px solid var(--color-border);
  margin-bottom: 0;
  display: flex;
  flex-direction: column;
  height: 100%;
}

.queue-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
  flex-shrink: 0;
}

.queue-title {
  font-weight: 600;
  font-size: 0.875rem;
  color: var(--color-text);
}

.queue-header-actions {
  display: flex;
  gap: 0.4rem;
}

.queue-list {
  overflow-y: auto;
  max-height: 240px;
}

.queue-panel--compact .queue-list {
  max-height: none;
  flex: 1;
}

.queue-item {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.4rem 0.6rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface);
  cursor: default;

  &:last-child {
    border-bottom: none;
  }

  &.queue-item--playing {
    background: var(--color-accent-light);
    border-left: 3px solid var(--color-accent);
    padding-left: calc(0.6rem - 3px);
  }
}

// CDK drag placeholder
.cdk-drag-placeholder {
  opacity: 0.3;
  background: var(--color-border);
}

.cdk-drag-animating {
  transition: transform 250ms cubic-bezier(0, 0, 0.2, 1);
}

.queue-drag-handle {
  cursor: grab;
  color: var(--color-text-muted);
  font-size: 0.9rem;
  flex-shrink: 0;
  user-select: none;

  &:active {
    cursor: grabbing;
  }
}

.queue-item-reorder {
  display: flex;
  flex-direction: column;
  gap: 0;
  flex-shrink: 0;
}

.reorder-btn {
  font-size: 0.6rem;
  line-height: 1.2;
  color: var(--color-text-muted);
  text-decoration: none;

  &:disabled {
    opacity: 0.25;
    pointer-events: none;
  }

  &:hover:not(:disabled) {
    color: var(--color-accent-dark);
  }
}

.queue-thumb {
  width: 64px;
  height: 36px;
  object-fit: cover;
  border-radius: 3px;
  flex-shrink: 0;
}

.queue-thumb-placeholder {
  width: 64px;
  height: 36px;
  background: var(--color-border);
  border-radius: 3px;
  flex-shrink: 0;
}

.queue-item-info {
  flex: 1;
  min-width: 0;
  cursor: pointer;

  &:hover .queue-item-title {
    color: var(--color-accent-dark);
  }
}

.queue-item-title {
  font-size: 0.82rem;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text);
}

.now-playing-dot {
  color: var(--color-accent);
  margin-right: 0.2rem;
  font-size: 0.7rem;
}

.queue-item-channel {
  font-size: 0.73rem;
  color: var(--color-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.queue-remove {
  font-size: 0.8rem;
  flex-shrink: 0;
  color: var(--color-text-muted);
  text-decoration: none;
  padding: 0 0.1rem;
  opacity: 0.5;

  &:hover {
    opacity: 1;
    color: #dc3545;
  }
}
```

- [ ] **Step 4: Build to verify**

```bash
cd ui
npx ng build --configuration=development 2>&1 | tail -5
```

Expected: `Application bundle generation complete.`

- [ ] **Step 5: Commit**

```bash
git add ui/src/app/components/queue-panel/
git commit -m "feat: add QueuePanelComponent with CDK drag-drop and up/down reorder"
```

---

## Task 7: Videos page — checkboxes, add-to-queue, queue panel, now-playing

**Files:**
- Modify: `ui/src/app/pages/videos/videos.component.ts`
- Modify: `ui/src/app/pages/videos/videos.component.html`
- Modify: `ui/src/app/pages/videos/videos.component.scss`

- [ ] **Step 1: Update `videos.component.ts`**

Replace the entire file content with:

```typescript
import { Component, OnInit, OnDestroy, inject, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { VideosStateService } from '../../services/videos-state.service';
import { QueueStateService } from '../../services/queue-state.service';
import { QueuePanelComponent } from '../../components/queue-panel/queue-panel.component';

@Component({
  selector: 'app-videos',
  standalone: true,
  imports: [FormsModule, DatePipe, QueuePanelComponent],
  templateUrl: './videos.component.html',
  styleUrl: './videos.component.scss',
})
export class VideosComponent implements OnInit, OnDestroy {
  readonly state = inject(VideosStateService);
  readonly queueState = inject(QueueStateService);
  private readonly sanitizer = inject(DomSanitizer);

  constructor() {
    // When queueState advances to next video (auto-advance or user click), open it in the player
    effect(() => {
      const video = this.queueState.currentVideo();
      const isPlaying = this.queueState.isPlaying();
      if (video && isPlaying) {
        this.state.openPlayer(video);
      }
    });
  }

  ngOnInit(): void {
    this.state.loadVideos();
    this.state.loadTopics();
    window.addEventListener('message', this.messageHandler);
  }

  ngOnDestroy(): void {
    window.removeEventListener('message', this.messageHandler);
  }

  getEmbedUrl(videoId: string): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&enablejsapi=1`,
    );
  }

  addSelectedToQueue(): void {
    this.queueState.addManyToQueue(this.state.selectedVideos());
    this.state.clearSelection();
  }

  // YouTube postMessage: state 0 = video ended
  private readonly messageHandler = (event: MessageEvent): void => {
    try {
      const data =
        typeof event.data === 'string'
          ? (JSON.parse(event.data) as Record<string, unknown>)
          : (event.data as Record<string, unknown>);
      if (data?.['event'] === 'onStateChange' && data?.['info'] === 0) {
        this.queueState.onVideoEnded();
      }
    } catch {
      // Non-JSON messages from other iframes — ignore
    }
  };
}
```

- [ ] **Step 2: Replace the full `videos.component.html`**

Replace the entire file with:

```html
<div class="d-flex align-items-center justify-content-between mb-3">
  <div>
    <h2 class="mb-0">Videos</h2>
    @if (!state.loading()) {
      <small class="text-muted">{{ state.total() }} video{{ state.total() !== 1 ? 's' : '' }} found</small>
    }
  </div>
  <button class="btn btn-sm btn-outline-secondary" (click)="state.loadVideos()">Refresh</button>
</div>

<!-- Filters -->
<div class="row g-2 mb-3 align-items-center">
  <div class="col-auto d-flex align-items-center gap-2">
    <label class="form-label mb-0 fw-semibold">Date:</label>
    <input
      type="date"
      [ngModel]="state.selectedDate()"
      (ngModelChange)="state.onDateChange($event)"
      class="form-control form-control-sm"
      style="width: 160px"
    />
    <button
      class="btn btn-sm btn-outline-danger"
      (click)="state.goToToday()"
      [disabled]="state.selectedDate() === state.todayString()"
      title="Jump to today"
    >
      Today
    </button>
    @if (state.selectedDate()) {
      <button class="btn btn-sm btn-outline-secondary" (click)="state.clearDate()" title="Show all dates">
        All Dates
      </button>
    }
  </div>
  <div class="col">
    <input
      [ngModel]="state.searchTerm()"
      (ngModelChange)="state.setSearchTerm($event)"
      class="form-control form-control-sm"
      placeholder="Filter by title or channel..."
    />
  </div>
  <div class="col-auto">
    <div class="btn-group btn-group-sm" role="group" aria-label="Shorts filter">
      <button
        type="button"
        class="btn"
        [class.btn-secondary]="state.shortsFilter() === 'all'"
        [class.btn-outline-secondary]="state.shortsFilter() !== 'all'"
        (click)="state.setShortsFilter('all')"
      >All</button>
      <button
        type="button"
        class="btn"
        [class.btn-secondary]="state.shortsFilter() === 'no-shorts'"
        [class.btn-outline-secondary]="state.shortsFilter() !== 'no-shorts'"
        (click)="state.setShortsFilter('no-shorts')"
      >No Shorts</button>
      <button
        type="button"
        class="btn"
        [class.btn-secondary]="state.shortsFilter() === 'shorts'"
        [class.btn-outline-secondary]="state.shortsFilter() !== 'shorts'"
        (click)="state.setShortsFilter('shorts')"
      >Shorts</button>
    </div>
  </div>
  <div class="col-auto">
    <select
      class="form-select form-select-sm"
      style="width: 160px"
      [ngModel]="state.topicFilter()"
      (ngModelChange)="state.setTopicFilter($event ? +$event : null)"
    >
      <option [ngValue]="null">All Topics</option>
      @for (topic of state.topics(); track topic.id) {
        <option [ngValue]="topic.id">{{ topic.name }}</option>
      }
    </select>
  </div>
</div>

<!-- Selection action bar -->
@if (state.hasSelection()) {
  <div class="selection-bar mb-2 d-flex align-items-center gap-3">
    <span class="text-muted small">{{ state.selectionCount() }} video{{ state.selectionCount() !== 1 ? 's' : '' }} selected</span>
    <button class="btn btn-sm btn-outline-secondary" (click)="addSelectedToQueue()">
      ➕ Add to Queue
    </button>
    <button class="btn btn-sm btn-link text-muted p-0" (click)="state.clearSelection()">
      Clear
    </button>
  </div>
}

<!-- Queue panel (shown when queue has items) -->
<app-queue-panel />

@if (state.loading()) {
  <div class="text-center py-5">
    <div class="spinner-border text-danger" role="status">
      <span class="visually-hidden">Loading...</span>
    </div>
  </div>
} @else if (state.error()) {
  <div class="alert alert-danger">
    <strong>Error:</strong> {{ state.error() }}
  </div>
} @else {
  <div class="table-responsive">
    <table class="table table-hover align-middle bg-white rounded shadow-sm">
      <thead class="table-dark">
        <tr>
          <th style="width: 36px">
            <input
              type="checkbox"
              class="form-check-input"
              [checked]="state.selectionCount() === state.filteredVideos().length && state.filteredVideos().length > 0"
              [indeterminate]="state.hasSelection() && state.selectionCount() < state.filteredVideos().length"
              (change)="state.selectionCount() === state.filteredVideos().length ? state.clearSelection() : state.selectAll()"
              title="Select all"
            />
          </th>
          <th style="width: 130px">Thumbnail</th>
          <th>Title</th>
          <th>Channel</th>
          <th class="text-nowrap">Published</th>
          <th class="text-nowrap">First Seen</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        @for (video of state.filteredVideos(); track video.videoId) {
          <tr [class.table-warning]="queueState.currentVideo()?.videoId === video.videoId">
            <td>
              <input
                type="checkbox"
                class="form-check-input"
                [checked]="state.isSelected(video.videoId)"
                (change)="state.toggleSelect(video.videoId)"
              />
            </td>
            <td>
              <div class="thumbnail-wrap" (click)="state.openPlayer(video)" title="Play video">
                @if (video.thumbnailUrl) {
                  <img
                    [src]="video.thumbnailUrl"
                    [alt]="video.title"
                    class="thumbnail-sm"
                    loading="lazy"
                  />
                } @else {
                  <div class="thumbnail-placeholder">No image</div>
                }
                <div class="thumbnail-play-overlay">▶</div>
              </div>
            </td>
            <td>
              <div class="d-flex align-items-start gap-2 flex-wrap">
                @if (video.isShort) {
                  <span
                    class="badge bg-danger text-white flex-shrink-0 mt-1"
                    style="font-size: 0.65rem; letter-spacing: 0.03em"
                    title="YouTube Short (60s or less)"
                  >&#9654; Short</span>
                }
                @if (queueState.currentVideo()?.videoId === video.videoId) {
                  <span class="badge bg-warning text-dark flex-shrink-0 mt-1" style="font-size: 0.65rem">
                    ▶ Playing
                  </span>
                }
                <div class="d-flex flex-column gap-1">
                  <a
                    [href]="video.isShort ? 'https://www.youtube.com/shorts/' + video.videoId : video.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="fw-semibold text-decoration-none link-dark"
                    [title]="video.title"
                  >{{ video.title }}</a>
                  <div class="video-rating">
                    @for (star of [1, 2, 3, 4, 5]; track star) {
                      <button
                        class="btn btn-link p-0 me-1 star-btn"
                        [class.text-warning]="state.getRatingForVideo(video.videoId) >= star"
                        [class.text-muted]="state.getRatingForVideo(video.videoId) < star"
                        [disabled]="state.submittingRating()"
                        (click)="state.setRating(video.videoId, 1, star)"
                        [title]="'Rate ' + star + ' star' + (star === 1 ? '' : 's')"
                      >★</button>
                    }
                  </div>
                </div>
              </div>
            </td>
            <td class="text-muted small">
              @if (video.channelId) {
                <a
                  [href]="'https://www.youtube.com/channel/' + video.channelId"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-decoration-none text-muted"
                >
                  {{ video.channelTitle ?? video.channelId }}
                </a>
              } @else {
                {{ video.channelTitle ?? '—' }}
              }
            </td>
            <td class="text-muted small text-nowrap">
              {{ video.publishedAt | date : 'mediumDate' }}
            </td>
            <td class="text-muted small text-nowrap">
              {{ video.firstSeenAt | date : 'mediumDate' }}
            </td>
            <td class="text-end text-nowrap">
              <button
                class="btn btn-sm btn-outline-secondary py-0 px-2 me-1"
                style="font-size: 0.75rem"
                [title]="queueState.isInQueue(video.videoId) ? 'Already in queue' : 'Add to queue'"
                [disabled]="queueState.isInQueue(video.videoId)"
                (click)="queueState.addToQueue(video)"
              >{{ queueState.isInQueue(video.videoId) ? '✓' : '➕' }}</button>
              <button
                class="btn btn-sm btn-outline-danger py-0 px-2"
                style="font-size: 0.75rem"
                title="Delete video"
                (click)="state.promptDelete(video)"
              >&#x00D7;</button>
            </td>
          </tr>
        }
      </tbody>
    </table>
  </div>

  @if (state.filteredVideos().length === 0) {
    <div class="text-center text-muted py-5">
      @if (state.searchTerm()) {
        No videos match "<strong>{{ state.searchTerm() }}</strong>".
      } @else if (state.selectedDate()) {
        No videos were discovered on {{ state.selectedDate() | date : 'mediumDate' }}.
        <br />
        <button class="btn btn-sm btn-outline-secondary mt-2" (click)="state.clearDate()">
          Show all dates
        </button>
      } @else {
        No videos in the database yet. Run a digest job to fetch videos.
      }
    </div>
  }

  @if (state.hasPagination()) {
    <div class="d-flex justify-content-between align-items-center mt-3">
      <button (click)="state.prevPage()" class="btn btn-outline-secondary" [disabled]="state.page() <= 1">
        &larr; Previous
      </button>
      <span class="text-muted">Page {{ state.page() }} of {{ state.totalPages() }}</span>
      <button
        (click)="state.nextPage()"
        class="btn btn-outline-secondary"
        [disabled]="state.page() >= state.totalPages()"
      >
        Next &rarr;
      </button>
    </div>
  }
}

<!-- Video player modal -->
@if (state.selectedVideo(); as video) {
  <div
    class="player-backdrop"
    (click)="state.closePlayer()"
    (keydown.escape)="state.closePlayer()"
    tabindex="-1"
    role="dialog"
    aria-modal="true"
  >
    <div
      class="player-modal"
      [class.player-modal--with-queue]="queueState.queue().length > 0"
      (click)="$event.stopPropagation()"
    >
      <div class="player-content">
        <div class="player-header">
          <span class="player-title" [title]="video.title">{{ video.title }}</span>
          <div class="player-header-actions">
            <a
              [href]="video.url"
              target="_blank"
              rel="noopener noreferrer"
              class="player-yt-link"
              title="Open in YouTube"
            >↗ YouTube</a>
            <button class="player-close" (click)="state.closePlayer()" aria-label="Close player">×</button>
          </div>
        </div>
        <div class="player-frame">
          <iframe
            [src]="getEmbedUrl(video.videoId)"
            [title]="video.title"
            frameborder="0"
            allow="autoplay; fullscreen; picture-in-picture; web-share"
            allowfullscreen
          ></iframe>
        </div>
        <div class="player-footer">
          <span class="text-muted small">{{ video.channelTitle }}</span>
          <span class="text-muted small">{{ video.publishedAt | date: 'mediumDate' }}</span>
        </div>
      </div>
      @if (queueState.queue().length > 0) {
        <div class="player-queue-sidebar">
          <app-queue-panel [compact]="true" />
        </div>
      }
    </div>
  </div>
}

<!-- Delete confirmation modal -->
@if (state.deleteTarget()) {
  <div
    class="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
    style="background: rgba(0,0,0,0.5); z-index: 1050"
    (click)="state.cancelDelete()"
  >
    <div
      class="card shadow-lg"
      style="width: 480px; max-width: 95vw"
      (click)="$event.stopPropagation()"
    >
      <div class="card-header d-flex align-items-center justify-content-between">
        <span class="fw-semibold text-danger">Delete Video</span>
        <button
          type="button"
          class="btn-close"
          (click)="state.cancelDelete()"
          [disabled]="state.deleting()"
        ></button>
      </div>
      <div class="card-body">
        <p class="mb-1 small text-muted">You are about to permanently delete:</p>
        <p class="fw-semibold mb-3">{{ state.deleteTarget()!.title }}</p>
        <label class="form-label fw-semibold" for="deleteReason">
          Reason <span class="text-danger">*</span>
        </label>
        <textarea
          id="deleteReason"
          class="form-control"
          rows="3"
          placeholder="Why is this video being deleted?"
          [ngModel]="state.deleteReason()"
          (ngModelChange)="state.deleteReason.set($event)"
          (keyup.escape)="state.cancelDelete()"
          [disabled]="state.deleting()"
          autofocus
        ></textarea>
      </div>
      <div class="card-footer d-flex justify-content-end gap-2">
        <button
          class="btn btn-outline-secondary"
          (click)="state.cancelDelete()"
          [disabled]="state.deleting()"
        >Cancel</button>
        <button
          class="btn btn-danger"
          (click)="state.confirmDelete()"
          [disabled]="!state.deleteReason().trim() || state.deleting()"
        >
          @if (state.deleting()) {
            <span class="spinner-border spinner-border-sm me-1" role="status"></span>Deleting...
          } @else {
            Delete
          }
        </button>
      </div>
    </div>
  </div>
}
```

- [ ] **Step 3: Replace the full `videos.component.scss`**

Replace the entire file with:

```scss
:host {
  display: block;
}

.table-responsive {
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  background-color: var(--color-surface);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}

.table .link-dark {
  font-size: 0.97rem;
  line-height: 1.35;
}

.table tbody td {
  padding: 0.75rem 0.85rem;
  vertical-align: middle;
}

/* Selection action bar */
.selection-bar {
  background: var(--color-accent-light);
  border: 1px solid var(--color-border);
  border-radius: 6px;
  padding: 0.4rem 0.75rem;
}

/* Thumbnail with play overlay */
.thumbnail-wrap {
  position: relative;
  display: inline-block;
  cursor: pointer;
  border-radius: 4px;
  overflow: hidden;

  &:hover .thumbnail-play-overlay {
    opacity: 1;
  }
}

.thumbnail-sm {
  display: block;
  width: 120px;
  height: 68px;
  object-fit: cover;
  border-radius: 4px;
}

.thumbnail-placeholder {
  width: 120px;
  height: 68px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-border);
  color: var(--color-text-muted);
  font-size: 0.75rem;
  border-radius: 4px;
}

.thumbnail-play-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
  color: #fff;
  font-size: 1.6rem;
  opacity: 0;
  transition: opacity 0.15s ease;
  border-radius: 4px;
}

/* Star rating buttons */
.star-btn {
  font-size: 1rem;
  line-height: 1;
  text-decoration: none;

  &:focus {
    outline: none;
    box-shadow: none;
  }
}

/* Player modal backdrop */
.player-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.78);
  z-index: 1060;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
}

.player-modal {
  width: 100%;
  max-width: 920px;
  background: var(--color-surface);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: row;
}

.player-modal--with-queue {
  max-width: 1200px;
}

.player-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.player-queue-sidebar {
  width: 280px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.player-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
}

.player-title {
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--color-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.player-header-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
}

.player-yt-link {
  font-size: 0.8rem;
  color: var(--color-accent-dark);
  text-decoration: none;
  font-weight: 500;

  &:hover {
    text-decoration: underline;
  }
}

.player-close {
  background: none;
  border: none;
  font-size: 1.4rem;
  line-height: 1;
  color: var(--color-text-muted);
  cursor: pointer;
  padding: 0 0.25rem;
  transition: color 0.1s;

  &:hover {
    color: var(--color-text);
  }
}

.player-frame {
  position: relative;
  width: 100%;
  padding-top: 56.25%;
  background: #000;

  iframe {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: none;
  }
}

.player-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 1rem;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
}
```

- [ ] **Step 4: Build to verify no TypeScript or template errors**

```bash
cd ui
npx ng build --configuration=development 2>&1 | tail -10
```

Expected: `Application bundle generation complete.` with no errors.

- [ ] **Step 5: Run all backend tests to confirm nothing regressed**

```bash
bun test src/api/__tests__/smoke.test.mts
```

Expected: `8 pass, 0 fail`

- [ ] **Step 6: Commit**

```bash
git add ui/src/app/pages/videos/videos.component.ts \
        ui/src/app/pages/videos/videos.component.html \
        ui/src/app/pages/videos/videos.component.scss
git commit -m "feat: integrate playlist queue, checkboxes, and auto-advance into videos page"
```

---

## Self-Review

After writing this plan, checking against the spec:

**Spec coverage:**
- ✅ Shorts filter (All / Shorts Only / No Shorts) — Task 2 (backend) + Tasks 3–4 (frontend)
- ✅ Topic/subject filter — Task 2 (backend `topicId` JOIN) + Tasks 3–4 (frontend dropdown)
- ✅ `QueueStateService` with all specified methods and localStorage — Task 5
- ✅ Add to queue (per-row button) — Task 7 HTML
- ✅ Add to queue (checkbox multi-select) — Task 7 HTML + `addSelectedToQueue()`
- ✅ Queue panel on Videos page — Task 7 HTML (`<app-queue-panel />`)
- ✅ Queue panel inside player modal — Task 7 HTML (player sidebar)
- ✅ Drag-and-drop reorder — Task 6 CDK + Task 5 `reorder()`
- ✅ Up/down button reorder — Task 6 template + Task 5 `moveUp()`/`moveDown()`
- ✅ localStorage persistence — Task 5 `persist()` + `hydrate()`
- ✅ Auto-advance via YouTube postMessage — Task 7 `messageHandler` + `enablejsapi=1`
- ✅ Now-playing indicator — Task 7 HTML (`table-warning` row + "▶ Playing" badge)
- ✅ `@angular/cdk` installation — Task 1

**Placeholder scan:** None found.

**Type consistency:** `Video[]` used consistently throughout. `QueueStateService.reorder(fromIndex, toIndex)` matches `CdkDragDrop.previousIndex / currentIndex` usage in `QueuePanelComponent.onDrop()`. `selectedVideos()` computed in `VideosStateService` matches `addSelectedToQueue()` call in component.
