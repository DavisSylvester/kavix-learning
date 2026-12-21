import type { IRuleInput } from '../interfaces/index.mjs';

/** Cheap pre-score: query words in title/description, freshness, and learned preferences. */
export function scoreByRules(input: IRuleInput): number {
  const title: string = input.title.toLowerCase();
  const desc: string = input.description.toLowerCase();
  const query: string = input.queryText.toLowerCase().trim();
  const words: string[] = query.split(/\s+/).filter((w) => w.length > 2);

  let score: number = 0;
  if (query && title.includes(query)) score += 3;
  if (query && desc.includes(query)) score += 2;
  if (words.length > 0) {
    const titleHits: number = words.filter((w) => title.includes(w)).length;
    score += (titleHits / words.length) * 2;
  }
  if (/\b(tutorial|how to|build|project|guide|walkthrough)\b/.test(title)) score += 0.8;
  if (/\b(beginner|step by step)\b/.test(title)) score += 0.4;

  const hoursOld: number = (Date.now() - new Date(input.publishedAt).getTime()) / 36e5;
  if (hoursOld < 24) score += 2;
  else if (hoursOld < 72) score += 1;
  else if (hoursOld < 168) score += 0.5;
  else if (hoursOld < 24 * 30) score += 0.2;

  score += input.channelPreference * 1.5;
  score += input.keywordPreference * 1.2;
  return score;
}
