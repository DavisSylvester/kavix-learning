import type { PatternKey, Reason } from '../types/index.mjs';
import type { IReasonInfo, ITaste, ITasteVideo } from '../interfaces/index.mjs';

/** Every reason chip, in display order. Clients render chips from this list (`GET /v1/feedback/reasons`). */
export const REASONS: IReasonInfo[] = [
  // One tap from the tile or player: the video does not fit what the topic is searching for. Hides it
  // and makes the AI work out why, right away, so similar videos stop being picked.
  { id: 'no_match', label: "Doesn't match criteria", verdict: 'down', group: 'content', scope: 'topic' },
  { id: 'off_topic', label: 'Off-topic', verdict: 'down', group: 'content', scope: 'topic' },
  { id: 'too_basic', label: 'Too basic', verdict: 'down', group: 'content', scope: 'topic' },
  { id: 'too_advanced', label: 'Too advanced', verdict: 'down', group: 'content', scope: 'topic' },
  { id: 'clickbait', label: 'Clickbait', verdict: 'down', group: 'style', scope: 'global' },
  { id: 'too_long', label: 'Too long', verdict: 'down', group: 'style', scope: 'global' },
  { id: 'low_quality', label: 'Low quality', verdict: 'down', group: 'style', scope: 'global' },
  { id: 'shorts', label: 'Shorts', verdict: 'down', group: 'format', scope: 'global' },
  { id: 'livestream', label: 'Livestream', verdict: 'down', group: 'format', scope: 'global' },
  { id: 'reaction_review', label: 'Reaction/review', verdict: 'down', group: 'format', scope: 'global' },
  { id: 'not_channel', label: 'Not this channel', verdict: 'down', group: 'hard', scope: 'hard' },
  { id: 'already_seen', label: 'Already seen', verdict: 'down', group: 'hard', scope: 'hard' },
  { id: 'great_depth', label: 'Great depth', verdict: 'up', group: 'like', scope: 'topic' },
  { id: 'right_level', label: 'Right level', verdict: 'up', group: 'like', scope: 'topic' },
  { id: 'good_channel', label: 'Good channel', verdict: 'up', group: 'like', scope: 'global' },
  { id: 'more_like_this', label: 'More like this', verdict: 'up', group: 'like', scope: 'topic' },
];

export function reasonInfo(id: Reason): IReasonInfo {
  const info = REASONS.find((r) => r.id === id);
  if (!info) throw new Error(`Unknown reason ${id}`);
  return info;
}

const PATTERNS: Record<PatternKey, RegExp> = {
  shorts: /#shorts?\b/i,
  livestream: /\b(live ?stream(ed|ing)?|streamed live|live now|premiere)\b|^\s*live\b|🔴/i,
  reaction_review: /\b(react(s|ion|ing)?|reviews?|reviewed|unboxing|first impressions?)\b/i,
  clickbait: /!{2,}|\?!|you won'?t believe|shocking|insane|gone wrong|must see|nobody tells you/i,
  too_basic: /\b(beginners?|intro(duction)?|basics|101|getting started|for dummies|what is)\b/i,
  too_advanced: /\b(advanced|deep dive|expert|masterclass|in-depth)\b/i,
};

/** Which learned title patterns a video matches. */
export function matchedPatterns(v: ITasteVideo): PatternKey[] {
  const out: PatternKey[] = [];
  for (const key of Object.keys(PATTERNS) as PatternKey[]) {
    if (key === 'shorts' ? v.isShort || PATTERNS.shorts.test(v.title) : PATTERNS[key].test(v.title)) out.push(key);
  }
  if (!out.includes('clickbait') && shoutedWords(v.title) >= 2) out.push('clickbait');
  return out;
}

function shoutedWords(title: string): number {
  return (title.match(/\b[A-Z]{4,}\b/g) ?? []).filter((w) => !/^(HTML|HTTP|JSON|CNC|DIY|LED|USB)$/.test(w)).length;
}

export function emptyTaste(): ITaste {
  return { blockedChannels: new Set(), seenVideos: new Set(), channelWeights: new Map(), patternWeights: new Map(), durationCapSeconds: null };
}

/** True when a hard rule hides the video ("Not this channel", "Already seen"). */
export function isHidden(v: ITasteVideo, taste: ITaste): boolean {
  return taste.seenVideos.has(v.videoId) || (v.channelId !== null && taste.blockedChannels.has(v.channelId));
}

/**
 * Score change from the user's soft taste, added to the rule score (which is roughly 0-12).
 * Channel weight counts most; each matched disliked pattern takes off up to 1.5; videos past the
 * learned length limit lose up to 2.
 */
export function tasteAdjustment(v: ITasteVideo, taste: ITaste): number {
  let delta = 0;
  if (v.channelId !== null) delta += (taste.channelWeights.get(v.channelId) ?? 0) * 2;
  for (const key of matchedPatterns(v)) delta += (taste.patternWeights.get(key) ?? 0) * 1.5;
  const cap = taste.durationCapSeconds;
  if (cap !== null && v.durationSeconds !== null && v.durationSeconds > cap) {
    delta -= Math.min(2, (v.durationSeconds - cap) / cap * 2);
  }
  return delta;
}
