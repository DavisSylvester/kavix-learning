import { Value } from '@sinclair/typebox/value';
import { RankBatchResultSchema, type RankResult } from '../types/index.mjs';
import type { IRankInput, IRankingHints } from '../interfaces/index.mjs';

/**
 * One system prompt and one output schema for every ranker, so results are comparable
 * whichever provider ran. Kept byte-stable (no dates, no per-run values) so Claude can cache it.
 */
export const RANKING_SYSTEM_PROMPT: string = `You rank YouTube videos for one person's daily digest.

For EVERY video in the input, return one result object with the same videoId.

Rules:
- ENGLISH ONLY. If the title or description is not primarily English, set isEnglish=false and relevanceScore=0.
- relevanceScore is 0-10: how useful the video is to someone who wants practical, current, hands-on content that
  matches the search context. Prefer tutorials, builds and projects, demonstrations, real implementation guidance and
  clear explanations. Score low for vague hype, clickbait, spam, reaction videos and unrelated news.
- summary: one or two plain sentences on what the video covers.
- reason: one short sentence on why it got that score.
- tags: up to 6 short lowercase topic tags.
- parentCategory / subCategory: a short two-level category (e.g. "Making" / "CNC"). Reuse a known category when one fits.

Return only the JSON object described by the schema.`;

/** JSON schema for the reply (TypeBox schema is plain JSON schema). */
export const RANKING_OUTPUT_SCHEMA: Record<string, unknown> = JSON.parse(JSON.stringify(RankBatchResultSchema)) as Record<string, unknown>;

export function buildRankingUserPrompt(inputs: IRankInput[], hints: IRankingHints): string {
  const videos = inputs.map((v) => ({
    videoId: v.videoId,
    searchContext: v.searchContext,
    title: v.title,
    channel: v.channelTitle ?? 'Unknown',
    description: v.description.slice(0, 1200),
  }));
  const hintLines: string[] = [];
  if (hints.knownCategories.length > 0) {
    hintLines.push(`Known categories: ${hints.knownCategories.slice(0, 40).join(', ')}`);
  }
  const channelHints = Object.entries(hints.channelCategoryHints);
  if (channelHints.length > 0) {
    hintLines.push(`The user files these channels under: ${channelHints.slice(0, 60).map(([c, cat]) => `${c} -> ${cat}`).join('; ')}`);
  }
  if (hints.taste && (hints.taste.wants.length > 0 || hints.taste.avoids.length > 0)) {
    hintLines.push(`This user's taste for this search. Score with it in mind.\nWants: ${hints.taste.wants.join('; ') || 'n/a'}\nAvoids: ${hints.taste.avoids.join('; ') || 'n/a'}`);
  }
  return `${hintLines.join('\n')}${hintLines.length > 0 ? '\n\n' : ''}Videos:\n${JSON.stringify(videos)}`;
}

/** Parses and validates a model's JSON reply; keeps only results for requested ids. Throws if invalid. */
export function parseRankingReply(text: string, inputs: IRankInput[]): RankResult[] {
  const json: unknown = JSON.parse(stripCodeFence(text));
  const parsed = Value.Parse(RankBatchResultSchema, json);
  const wanted = new Set(inputs.map((i) => i.videoId));
  const seen = new Set<string>();
  const results: RankResult[] = [];
  for (const r of parsed.results) {
    if (!wanted.has(r.videoId) || seen.has(r.videoId)) continue;
    seen.add(r.videoId);
    results.push({ ...r, relevanceScore: Math.max(0, Math.min(10, r.relevanceScore)), tags: r.tags.slice(0, 6) });
  }
  return results;
}

function stripCodeFence(text: string): string {
  const trimmed = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  return fence?.[1] ?? trimmed;
}
