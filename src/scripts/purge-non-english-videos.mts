/**
 * One-time cleanup: delete all videos where defaultLanguage is set
 * to a non-English language code (i.e. not '' and not 'en*').
 *
 * Deletes dependent rows from run_videos and ratings first to satisfy
 * foreign key constraints, then removes the videos themselves.
 *
 * Run with: bun run src/scripts/purge-non-english-videos.mts
 */

import { and, inArray, ne, notLike } from 'drizzle-orm';
import { db } from '../repository/db.mts';
import { ratings, runVideos, videos } from '../repository/schema.mts';

const nonEnglishWhere = and(
  ne(videos.defaultLanguage, ''),
  notLike(videos.defaultLanguage, 'en%'),
);

const targets = await db
  .select({ videoId: videos.videoId, lang: videos.defaultLanguage })
  .from(videos)
  .where(nonEnglishWhere);

if (targets.length === 0) {
  console.log('No non-English videos found — nothing to delete.');
  process.exit(0);
}

const ids = targets.map((v) => v.videoId);

const langCounts = targets.reduce<Record<string, number>>((acc, v) => {
  acc[v.lang] = (acc[v.lang] ?? 0) + 1;
  return acc;
}, {});

console.log(`Found ${ids.length} non-English video(s):`);
for (const [lang, count] of Object.entries(langCounts).sort()) {
  console.log(`  ${lang}: ${count}`);
}
console.log();

db.transaction((tx) => {
  const deletedRunVideos = tx.delete(runVideos).where(inArray(runVideos.videoId, ids)).returning({ id: runVideos.id }).all();
  console.log(`Deleted ${deletedRunVideos.length} run_videos row(s).`);

  const deletedRatings = tx.delete(ratings).where(inArray(ratings.videoId, ids)).returning({ id: ratings.id }).all();
  console.log(`Deleted ${deletedRatings.length} ratings row(s).`);

  const deletedVideos = tx.delete(videos).where(nonEnglishWhere).returning({ videoId: videos.videoId }).all();
  console.log(`Deleted ${deletedVideos.length} video(s).`);
});

console.log('\nDone.');
