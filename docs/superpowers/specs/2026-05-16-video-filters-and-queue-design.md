# Video Filters & Playlist Queue — Design Spec

## Goal

Add shorts/topic filters to the video search and a persistent, reorderable playlist queue that plays videos one after another, accessible both on the Videos page and inside the player modal.

---

## Scope

Two independent but co-shipped features:

1. **Video search filters** — shorts toggle (All / Shorts Only / No Shorts) and topic/subject dropdown
2. **Playlist queue** — add videos via per-row button or checkbox multi-select, reorder by drag-and-drop or up/down buttons, auto-advance on video end, persisted to `localStorage`

---

## Architecture

### New Files

| File | Purpose |
|------|---------|
| `ui/src/app/services/queue-state.service.ts` | All playlist state: ordered queue, current index, localStorage sync, auto-advance |
| `ui/src/app/components/queue-panel/queue-panel.component.ts` | Reusable queue panel rendered on the Videos page and inside the player modal |
| `ui/src/app/components/queue-panel/queue-panel.component.html` | Queue panel template |
| `ui/src/app/components/queue-panel/queue-panel.component.scss` | Queue panel styles |

### Modified Files

| File | Change |
|------|--------|
| `src/api/videos/videos.service.mts` | Add `isShort` and `topicId` filter params with JOIN |
| `src/api/videos/router.mts` | Expose `isShort` and `topicId` as optional query params |
| `ui/src/app/services/api.service.ts` | Pass `isShort` and `topicId` to `getVideos()` |
| `ui/src/app/services/videos-state.service.ts` | Add `shortsFilter`, `topicFilter`, `selectedVideoIds` signals; update `loadVideos()` |
| `ui/src/app/pages/videos/videos.component.ts` | Import `QueuePanelComponent`, wire postMessage listener for auto-advance |
| `ui/src/app/pages/videos/videos.component.html` | Add checkbox column, filter controls, queue panel, "add to queue" buttons, now-playing indicator |
| `ui/src/app/pages/videos/videos.component.scss` | Styles for selection bar, queue panel, now-playing indicator |
| `ui/src/app/app.config.ts` | No change needed — `DragDropModule` is imported directly in standalone components that use it |

---

## Feature 1: Video Search Filters

### Shorts Filter

Three-state toggle in the filter bar: **All** / **Shorts Only** / **No Shorts**.

- Signal: `shortsFilter = signal<'all' | 'shorts' | 'no-shorts'>('all')`
- Maps to API param `isShort`: omit for `'all'`, `'1'` for `'shorts'`, `'0'` for `'no-shorts'`
- Changing the filter resets to page 1 and calls `loadVideos()`

### Topic Filter

Dropdown of existing Topics fetched from `GET /v1/topics`.

- Signal: `topicFilter = signal<number | null>(null)`
- Null means "all topics" (no filter applied)
- Changing the filter resets to page 1 and calls `loadVideos()`
- Topics are loaded once on component init and cached in `VideosStateService`

### Backend Changes

**`src/api/videos/videos.service.mts`:**

```typescript
export interface ListVideosParams {
  page: number;
  pageSize: number;
  date: string | null;
  englishOnly: boolean;
  isShort: boolean | null;   // null = no filter
  topicId: number | null;    // null = no filter
}
```

- `isShort` filter: `AND videos.is_short = ?` when not null
- `topicId` filter: `INNER JOIN run_videos ON run_videos.video_id = videos.video_id AND run_videos.topic_id = ?`
- Both are additive — can combine with date and englishOnly filters
- Count query mirrors same WHERE/JOIN to keep pagination correct

**`src/api/videos/router.mts`:**
- Add `isShort: t.Optional(t.String())` and `topicId: t.Optional(t.String())` to query schema
- Parse and pass to `listVideos()`

---

## Feature 2: Playlist Queue

### `QueueStateService`

```typescript
@Injectable({ providedIn: 'root' })
export class QueueStateService {
  readonly queue = signal<Video[]>([]);
  readonly currentIndex = signal<number>(-1);
  readonly isPlaying = signal<boolean>(false);
  readonly currentVideo = computed(() => this.queue()[this.currentIndex()] ?? null);

  // Persistence: effect syncs queue to localStorage on every change
  // Hydration: constructor reads localStorage on init

  addToQueue(video: Video): void          // no-op if videoId already in queue
  addManyToQueue(videos: Video[]): void   // batch add, skip duplicates
  removeFromQueue(videoId: string): void  // adjusts currentIndex if needed
  clearQueue(): void
  moveUp(index: number): void             // swap with index - 1
  moveDown(index: number): void           // swap with index + 1
  reorder(fromIndex: number, toIndex: number): void  // CDK drop handler
  playVideo(index: number): void          // sets currentIndex + isPlaying
  onVideoEnded(): void                    // advance index; stop if at end
  isInQueue(videoId: string): boolean
}
```

**`reorder()` contract:** After moving an item, `currentIndex` is updated so the currently-playing video tracks to its new position.

**`removeFromQueue()` contract:**
- If removed item is before `currentIndex`, decrement `currentIndex`
- If removed item IS `currentIndex`, stop playback (`isPlaying = false`, `currentIndex = -1`)
- If removed item is after `currentIndex`, no change

**localStorage key:** `ydd-queue` — stores `{ queue: Video[], currentIndex: number }`. Parse errors silently reset to empty queue.

### Checkbox Selection (in `VideosStateService`)

```typescript
readonly selectedVideoIds = signal<Set<string>>(new Set());

toggleSelect(videoId: string): void
selectAll(): void    // selects all filteredVideos()
clearSelection(): void
```

### Auto-Advance (YouTube postMessage API)

The `VideosComponent` registers a `window.addEventListener('message', handler)` on init (removed on destroy). The handler checks:

```typescript
if (event.data?.event === 'onStateChange' && event.data?.info === 0) {
  this.queueState.onVideoEnded();
}
```

YouTube state `0` = video ended. The iframe embed URL includes `&enablejsapi=1` to enable postMessage events. The `origin` parameter is not hardcoded — the embed URL uses `window.location.origin`.

### `QueuePanelComponent`

Standalone component, injected with `QueueStateService`. Rendered in two places:

1. **Videos page** — collapsible panel between the filter bar and the video table, shown only when `queue().length > 0`
2. **Player modal** — 280px right sidebar added to the existing modal when `queue().length > 0`; player area shrinks to fill remaining width

Template structure:
```
[Queue header: count + Clear All + Play All buttons]
[CDK drag list]
  For each item:
    [drag handle ☰] [▲] [▼] [thumbnail] [title + channel] [▶ play] [✕ remove]
[/CDK drag list]
```

The currently-playing item gets an amber left border and "Now Playing" label.

### Videos Table Updates

- **Checkbox column** (leftmost): `<input type="checkbox">` per row; header checkbox does select-all
- **Now-playing indicator**: amber `▶` dot on the row matching `queueState.currentVideo()?.videoId`
- **Add to Queue button** (➕): next to the existing delete button; disabled and shows a checkmark if already in queue
- **Selection action bar**: appears above the table when `selectedVideoIds().size > 0`:
  ```
  N video(s) selected  [ Add to Queue ]  [ Clear Selection ]
  ```

---

## UI Layout

### Filter Bar (updated)
```
[ Date ] [Today] [All Dates]  [Search...]  [All ▾ Shorts]  [All Topics ▾]
```

### Videos Page with Queue Panel
```
┌─ Filter bar ──────────────────────────────────────────────────────┐
│ [selection action bar — shown when items selected]                │
├─ Queue (3 videos) ────────────────────────[ Clear All ][ Play All]┤
│ ☰ ▲▼ [thumb] Title A                          Channel       [✕]   │
│ ☰ ▲▼ [thumb] ▶ Now Playing: Title B           Channel       [✕]   │
│ ☰ ▲▼ [thumb] Title C                          Channel       [✕]   │
├─ Video table ─────────────────────────────────────────────────────┤
│ ☐  [thumb]  Title          Channel  Published  Seen   [➕][✕]     │
```

### Player Modal with Queue Sidebar
```
┌─────────────────────────────────────────────────────┬────────────┐
│ Title                              [↗ YouTube]  [×] │ Queue (3)  │
├──────────────────────────────┬──────────────────────┤ ────────── │
│                              │                      │ ▶ Title B  │
│       16:9 video player      │   280px queue panel  │   Title A  │
│                              │   (scrollable)       │   Title C  │
├──────────────────────────────┴──────────────────────┤            │
│ Channel                               Published date │            │
└─────────────────────────────────────────────────────┴────────────┘
```

---

## Error Handling & Edge Cases

| Scenario | Behaviour |
|----------|-----------|
| Add duplicate video to queue | Silently ignored (check by `videoId`) |
| `onVideoEnded` at last item | `isPlaying = false`; index stays at last item (no loop) |
| `topicId` filter returns no videos | Standard empty-state message |
| localStorage parse error | Catch, start with empty queue, log warning |
| Reorder while playing | `currentIndex` tracks the moved video to its new position |
| Remove now-playing item | Stop playback; `currentIndex = -1` |
| Remove item before current | Decrement `currentIndex` to keep same video playing |
| postMessage from other origins | Handler checks `event.origin` matches YouTube domains |

---

## Testing

### Backend
- `videos.service.mts`: unit tests for `isShort` filter, `topicId` join, combined filters
- Smoke test: extend existing suite with `isShort=1` and `topicId=1` query params

### Frontend — `QueueStateService`
- `addToQueue`: appends, ignores duplicate
- `removeFromQueue`: adjusts index correctly for all three cases
- `reorder`: moves item, currentIndex tracks the video
- `onVideoEnded`: advances index; stops at end
- `clearQueue`: resets queue and index
- localStorage hydration: valid JSON restores state; invalid JSON resets gracefully

### Frontend — `VideosStateService`
- `shortsFilter` change produces correct `isShort` API param
- `topicFilter` change produces correct `topicId` API param
- `selectAll` selects all `filteredVideos()` ids
- `toggleSelect` adds/removes correctly

### Frontend — `QueuePanelComponent`
- Renders queue items in order
- Up/down buttons call correct service methods
- Remove button calls `removeFromQueue`
- Play button calls `playVideo`

No E2E tests for CDK drag-and-drop (covered by CDK's own test suite).

---

## Dependencies

- `@angular/cdk` — install via `ng add @angular/cdk` (free, official Angular package)
- No other new dependencies
