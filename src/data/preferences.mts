import { logger } from "../config/logger.mjs";

const DATA_DIR = "data";
const BLOCKED_FILE = `${DATA_DIR}/blocked.json`;
const OVERRIDES_FILE = `${DATA_DIR}/category-overrides.json`;
const SHORTS_FILE = `${DATA_DIR}/shorts-overrides.json`;

interface BlockedEntry {
  id: string;
  type: "video" | "channel";
  title: string;
  blockedAt: string;
}

interface CategoryOverride {
  videoId: string;
  videoTitle: string;
  channelTitle: string;
  originalCategory: string;
  correctedCategory: string;
  correctedAt: string;
}

async function ensureDataDir(): Promise<void> {
  const { mkdir } = await import("node:fs/promises");
  await mkdir(DATA_DIR, { recursive: true });
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const file = Bun.file(path);
    if (await file.exists()) {
      return await file.json() as T;
    }
  } catch {
    logger.warn(`Failed to read ${path}, using fallback`);
  }
  return fallback;
}

async function writeJson<T>(path: string, data: T): Promise<void> {
  await ensureDataDir();
  await Bun.write(path, JSON.stringify(data, null, 2));
}

// ── Blocked videos/channels ──

export async function getBlocked(): Promise<BlockedEntry[]> {
  return readJson<BlockedEntry[]>(BLOCKED_FILE, []);
}

export async function getBlockedIds(): Promise<{ videoIds: Set<string>; channelIds: Set<string> }> {
  const blocked = await getBlocked();
  return {
    videoIds: new Set(blocked.filter((b) => b.type === "video").map((b) => b.id)),
    channelIds: new Set(blocked.filter((b) => b.type === "channel").map((b) => b.id)),
  };
}

export async function blockVideo(videoId: string, title: string): Promise<void> {
  const blocked = await getBlocked();
  if (blocked.some((b) => b.id === videoId && b.type === "video")) return;

  blocked.push({ id: videoId, type: "video", title, blockedAt: new Date().toISOString() });
  await writeJson(BLOCKED_FILE, blocked);
  logger.info(`Blocked video: ${title} (${videoId})`);
}

export async function blockChannel(channelId: string, title: string): Promise<void> {
  const blocked = await getBlocked();
  if (blocked.some((b) => b.id === channelId && b.type === "channel")) return;

  blocked.push({ id: channelId, type: "channel", title, blockedAt: new Date().toISOString() });
  await writeJson(BLOCKED_FILE, blocked);
  logger.info(`Blocked channel: ${title} (${channelId})`);
}

export async function unblock(id: string): Promise<boolean> {
  const blocked = await getBlocked();
  const filtered = blocked.filter((b) => b.id !== id);
  if (filtered.length === blocked.length) return false;

  await writeJson(BLOCKED_FILE, filtered);
  logger.info(`Unblocked: ${id}`);
  return true;
}

// ── Category overrides ──

export async function getCategoryOverrides(): Promise<CategoryOverride[]> {
  return readJson<CategoryOverride[]>(OVERRIDES_FILE, []);
}

export async function getCategoryOverrideMap(): Promise<Map<string, string>> {
  const overrides = await getCategoryOverrides();
  return new Map(overrides.map((o) => [o.videoId, o.correctedCategory]));
}

/**
 * Returns channel-level category patterns learned from manual overrides.
 * If a channel has been re-categorized multiple times to the same category,
 * that becomes a hint for future classification.
 */
export async function getChannelCategoryHints(): Promise<Map<string, string>> {
  const overrides = await getCategoryOverrides();
  const channelCounts = new Map<string, Map<string, number>>();

  for (const o of overrides) {
    const counts = channelCounts.get(o.channelTitle) ?? new Map<string, number>();
    counts.set(o.correctedCategory, (counts.get(o.correctedCategory) ?? 0) + 1);
    channelCounts.set(o.channelTitle, counts);
  }

  const hints = new Map<string, string>();
  for (const [channel, counts] of channelCounts) {
    let maxCount = 0;
    let topCategory = "";
    for (const [cat, count] of counts) {
      if (count >= 2 && count > maxCount) {
        maxCount = count;
        topCategory = cat;
      }
    }
    if (topCategory) {
      hints.set(channel, topCategory);
    }
  }

  return hints;
}

export async function setCategoryOverride(
  videoId: string,
  videoTitle: string,
  channelTitle: string,
  originalCategory: string,
  correctedCategory: string,
): Promise<void> {
  const overrides = await getCategoryOverrides();
  const existing = overrides.findIndex((o) => o.videoId === videoId);

  const entry: CategoryOverride = {
    videoId,
    videoTitle,
    channelTitle,
    originalCategory,
    correctedCategory,
    correctedAt: new Date().toISOString(),
  };

  if (existing >= 0) {
    overrides[existing] = entry;
  } else {
    overrides.push(entry);
  }

  await writeJson(OVERRIDES_FILE, overrides);
  logger.info(`Category override: "${videoTitle}" ${originalCategory} → ${correctedCategory}`);
}

// ── Shorts overrides ──

interface ShortsOverride {
  videoId: string;
  title: string;
  channelTitle: string;
  markedAt: string;
}

export async function getShortsOverrides(): Promise<Set<string>> {
  const overrides = await readJson<ShortsOverride[]>(SHORTS_FILE, []);
  return new Set(overrides.map((o) => o.videoId));
}

export async function getChannelShortsHints(): Promise<Set<string>> {
  const overrides = await readJson<ShortsOverride[]>(SHORTS_FILE, []);
  const channelCounts = new Map<string, number>();

  for (const o of overrides) {
    channelCounts.set(o.channelTitle, (channelCounts.get(o.channelTitle) ?? 0) + 1);
  }

  const hints = new Set<string>();
  for (const [channel, count] of channelCounts) {
    if (count >= 3) {
      hints.add(channel);
    }
  }
  return hints;
}

export async function markAsShort(videoId: string, title: string, channelTitle: string): Promise<void> {
  const overrides = await readJson<ShortsOverride[]>(SHORTS_FILE, []);
  if (overrides.some((o) => o.videoId === videoId)) return;

  overrides.push({ videoId, title, channelTitle, markedAt: new Date().toISOString() });
  await writeJson(SHORTS_FILE, overrides);
  logger.info(`Marked as Short: "${title}"`);
}
