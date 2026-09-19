import { Database } from "bun:sqlite";
import { logger } from "../config/logger.mjs";
import { mkdir } from "node:fs/promises";

const DB_PATH = "data/digest.db";

let db: Database | null = null;

export function getDb(): Database {
  if (db) return db;

  db = new Database(DB_PATH);
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");

  // Ratings table
  db.run(`
    CREATE TABLE IF NOT EXISTS ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      videoId TEXT NOT NULL,
      title TEXT NOT NULL,
      channelId TEXT NOT NULL,
      channelTitle TEXT NOT NULL,
      parentCategory TEXT NOT NULL,
      subCategory TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
      ratedAt TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(videoId)
    )
  `);

  // Interest scores (computed from ratings)
  db.run(`
    CREATE TABLE IF NOT EXISTS channel_scores (
      channelId TEXT PRIMARY KEY,
      channelTitle TEXT NOT NULL,
      avgRating REAL NOT NULL,
      totalRatings INTEGER NOT NULL,
      lastUpdated TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS category_scores (
      category TEXT PRIMARY KEY,
      avgRating REAL NOT NULL,
      totalRatings INTEGER NOT NULL,
      lastUpdated TEXT NOT NULL
    )
  `);

  // Watch queue for playlist creation
  db.run(`
    CREATE TABLE IF NOT EXISTS watch_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      videoId TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      channelTitle TEXT NOT NULL,
      thumbnailUrl TEXT NOT NULL DEFAULT '',
      duration TEXT NOT NULL DEFAULT '',
      digestDate TEXT NOT NULL DEFAULT '',
      sortOrder INTEGER NOT NULL DEFAULT 0,
      addedAt TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);

  logger.info("SQLite database initialized");
  return db;
}

export async function ensureDb(): Promise<void> {
  await mkdir("data", { recursive: true });
  getDb();
}

// ── Rating CRUD ──

export interface RatingInput {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  parentCategory: string;
  subCategory: string;
  rating: number;
}

export function saveRating(input: RatingInput): void {
  const db = getDb();
  db.run(
    `INSERT INTO ratings (videoId, title, channelId, channelTitle, parentCategory, subCategory, rating)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(videoId) DO UPDATE SET
       rating = excluded.rating,
       ratedAt = datetime('now')`,
    [input.videoId, input.title, input.channelId, input.channelTitle, input.parentCategory, input.subCategory, input.rating],
  );

  // Recompute scores after each rating
  recomputeScores();
}

export function getRating(videoId: string): number | null {
  const db = getDb();
  const row = db.query("SELECT rating FROM ratings WHERE videoId = ?").get(videoId) as { rating: number } | null;
  return row?.rating ?? null;
}

export function getAllRatings(): Map<string, number> {
  const db = getDb();
  const rows = db.query("SELECT videoId, rating FROM ratings").all() as Array<{ videoId: string; rating: number }>;
  return new Map(rows.map((r) => [r.videoId, r.rating]));
}

export function getRecentRatings(limit: number = 50): Array<RatingInput & { ratedAt: string }> {
  const db = getDb();
  return db.query(
    "SELECT videoId, title, channelId, channelTitle, parentCategory, subCategory, rating, ratedAt FROM ratings ORDER BY ratedAt DESC LIMIT ?",
  ).all(limit) as Array<RatingInput & { ratedAt: string }>;
}

// ── Score computation ──

function recomputeScores(): void {
  const db = getDb();
  const now = new Date().toISOString();

  // Channel scores
  db.run("DELETE FROM channel_scores");
  db.run(
    `INSERT INTO channel_scores (channelId, channelTitle, avgRating, totalRatings, lastUpdated)
     SELECT channelId, channelTitle, AVG(rating), COUNT(*), ?
     FROM ratings
     GROUP BY channelId`,
    [now],
  );

  // Category scores (parent > sub combined)
  db.run("DELETE FROM category_scores");
  db.run(
    `INSERT INTO category_scores (category, avgRating, totalRatings, lastUpdated)
     SELECT parentCategory || ' > ' || subCategory, AVG(rating), COUNT(*), ?
     FROM ratings
     GROUP BY parentCategory, subCategory`,
    [now],
  );

  // Also store parent-level scores
  db.run(
    `INSERT OR REPLACE INTO category_scores (category, avgRating, totalRatings, lastUpdated)
     SELECT parentCategory, AVG(rating), COUNT(*), ?
     FROM ratings
     GROUP BY parentCategory`,
    [now],
  );
}

// ── Interest prediction ──

interface InterestScore {
  channelScore: number;
  categoryScore: number;
  subCategoryScore: number;
  combinedScore: number;
}

export function predictInterest(
  channelId: string,
  parentCategory: string,
  subCategory: string,
): InterestScore {
  const db = getDb();

  const channelRow = db.query("SELECT avgRating, totalRatings FROM channel_scores WHERE channelId = ?")
    .get(channelId) as { avgRating: number; totalRatings: number } | null;

  const parentRow = db.query("SELECT avgRating, totalRatings FROM category_scores WHERE category = ?")
    .get(parentCategory) as { avgRating: number; totalRatings: number } | null;

  const subRow = db.query("SELECT avgRating, totalRatings FROM category_scores WHERE category = ?")
    .get(`${parentCategory} > ${subCategory}`) as { avgRating: number; totalRatings: number } | null;

  // Default score of 2.5 (middle) when no data
  const channelScore = channelRow ? channelRow.avgRating : 2.5;
  const categoryScore = parentRow ? parentRow.avgRating : 2.5;
  const subCategoryScore = subRow ? subRow.avgRating : 2.5;

  // Weighted: channel 50%, sub-category 30%, parent category 20%
  // Boost weight for items with more ratings (confidence)
  const channelWeight = channelRow ? Math.min(0.5 + (channelRow.totalRatings * 0.02), 0.6) : 0.2;
  const subWeight = subRow ? 0.3 : 0.15;
  const parentWeight = 1 - channelWeight - subWeight;

  const combinedScore = (channelScore * channelWeight) + (subCategoryScore * subWeight) + (categoryScore * parentWeight);

  return { channelScore, categoryScore, subCategoryScore, combinedScore };
}

export function getRatingStats(): { totalRatings: number; uniqueChannels: number; uniqueCategories: number } {
  const db = getDb();
  const total = db.query("SELECT COUNT(*) as count FROM ratings").get() as { count: number };
  const channels = db.query("SELECT COUNT(DISTINCT channelId) as count FROM ratings").get() as { count: number };
  const categories = db.query("SELECT COUNT(*) as count FROM category_scores").get() as { count: number };

  return {
    totalRatings: total.count,
    uniqueChannels: channels.count,
    uniqueCategories: categories.count,
  };
}

// ── Watch Queue ──

export interface QueueItem {
  id: number;
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  duration: string;
  digestDate: string;
  sortOrder: number;
  addedAt: string;
}

export function addToQueue(videoId: string, title: string, channelTitle: string, thumbnailUrl: string, duration: string, digestDate: string): void {
  const db = getDb();
  const maxOrder = db.query("SELECT COALESCE(MAX(sortOrder), 0) as m FROM watch_queue").get() as { m: number };
  db.run(
    `INSERT INTO watch_queue (videoId, title, channelTitle, thumbnailUrl, duration, digestDate, sortOrder)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(videoId) DO NOTHING`,
    [videoId, title, channelTitle, thumbnailUrl, duration, digestDate, maxOrder.m + 1],
  );
}

export function removeFromQueue(videoId: string): void {
  const db = getDb();
  db.run("DELETE FROM watch_queue WHERE videoId = ?", [videoId]);
}

export function getQueue(): QueueItem[] {
  const db = getDb();
  return db.query("SELECT * FROM watch_queue ORDER BY sortOrder ASC").all() as QueueItem[];
}

export function getQueueVideoIds(): Set<string> {
  const db = getDb();
  const rows = db.query("SELECT videoId FROM watch_queue").all() as Array<{ videoId: string }>;
  return new Set(rows.map((r) => r.videoId));
}

export function reorderQueue(videoIds: string[]): void {
  const db = getDb();
  const stmt = db.prepare("UPDATE watch_queue SET sortOrder = ? WHERE videoId = ?");
  for (let i = 0; i < videoIds.length; i++) {
    stmt.run(i + 1, videoIds[i]);
  }
}

export function moveInQueue(videoId: string, direction: "up" | "down"): void {
  const queue = getQueue();
  const idx = queue.findIndex((q) => q.videoId === videoId);
  if (idx === -1) return;

  const swapIdx = direction === "up" ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= queue.length) return;

  const db = getDb();
  const currentOrder = queue[idx]!.sortOrder;
  const swapOrder = queue[swapIdx]!.sortOrder;
  db.run("UPDATE watch_queue SET sortOrder = ? WHERE videoId = ?", [swapOrder, queue[idx]!.videoId]);
  db.run("UPDATE watch_queue SET sortOrder = ? WHERE videoId = ?", [currentOrder, queue[swapIdx]!.videoId]);
}

export function clearQueue(): void {
  const db = getDb();
  db.run("DELETE FROM watch_queue");
}
