import { describe, it, expect } from 'bun:test';
import { chipsFor, describeSuggestion, hiddenNotice, withoutPick } from './feedback-logic';
import type { IReasonInfo, ITuningPanel } from '../interfaces';

const reasons: IReasonInfo[] = [
  { id: 'off_topic', label: 'Off-topic', verdict: 'down', group: 'content', scope: 'topic' },
  { id: 'great_depth', label: 'Great depth', verdict: 'up', group: 'like', scope: 'topic' },
  { id: 'not_channel', label: 'Not this channel', verdict: 'down', group: 'hard', scope: 'hard' },
];

describe('chipsFor', () => {
  it('offers only the chips of the chosen direction, in order', () => {
    expect(chipsFor(reasons, 'down').map((r) => r.id)).toEqual(['off_topic', 'not_channel']);
    expect(chipsFor(reasons, 'up').map((r) => r.id)).toEqual(['great_depth']);
    expect(chipsFor(reasons, null)).toEqual([]);
  });
});

describe('withoutPick', () => {
  it('removes one Better pick and keeps the rest of the panel', () => {
    const pick = (id: string): ITuningPanel['betterPicks'][number] => ({
      videoId: id, title: id, description: '', channelId: null, channelTitle: null, publishedAt: '', url: '', thumbnailUrl: null,
      firstSeenAt: '', isShort: false, defaultLanguage: 'en', source: 'topic', parentCategory: null, subCategory: null,
      score: 1, summary: null, reason: null, query: 'q', becauseOf: null, foundAt: '',
    });
    const panel: ITuningPanel = {
      topicId: 't', profile: null, betterPicks: [pick('a'), pick('b')], refine: { refinesToday: 1, cap: 30, allowed: true, reason: null },
      suggestions: [], canDecide: true, tunePrompt: false, dislikesSinceReview: 0,
    };
    expect(withoutPick(panel, 'a')?.betterPicks.map((b) => b.videoId)).toEqual(['b']);
    expect(withoutPick(panel, 'a')?.refine.cap).toBe(30);
    expect(withoutPick(null, 'a')).toBeNull();
  });
});

describe('describeSuggestion', () => {
  const base = { id: 's', topicId: 't', queryId: 'q', rationale: 'r', evidenceVideoIds: [], status: 'pending' as const, createdAt: '' };
  it('says each change in plain words', () => {
    expect(describeSuggestion({ ...base, action: 'add', before: null, after: 'cnc build' })).toBe('Add the query “cnc build”');
    expect(describeSuggestion({ ...base, action: 'deactivate', before: 'news', after: null })).toBe('Turn off the query “news”');
    expect(describeSuggestion({ ...base, action: 'add_exclusion', before: 'extrusion', after: 'review' })).toContain('“extrusion -review”');
  });
});

describe('hiddenNotice', () => {
  it('names the channel for a channel hide', () => {
    expect(hiddenNotice(['not_channel'], 'Acme')).toBe('Hidden: Acme.');
  });
  it("explains a doesn't-match hide", () => {
    expect(hiddenNotice(['no_match'], null)).toContain("doesn't match");
  });
  it('falls back to Hidden.', () => {
    expect(hiddenNotice(['already_seen'], null)).toBe('Hidden.');
  });
});
