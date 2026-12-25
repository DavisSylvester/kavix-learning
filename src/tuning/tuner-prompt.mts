import { Value } from '@sinclair/typebox/value';
import { TuningResultSchema, type TuningResult } from '../types/index.mjs';
import type { ITunerInput } from '../interfaces/index.mjs';

/** Kept byte-stable (no dates, no per-call values) so it can be cached. */
export const TUNER_SYSTEM_PROMPT: string = `You tune one person's YouTube search topic from their feedback.

You get the topic name, its saved YouTube search queries (with ids), the current taste profile (may be empty), and
their recent verdicts: thumbs up or down, reason chips, an optional note, and each video's title and channel.

Reason chips: no_match, off_topic, too_basic, too_advanced (about this topic); clickbait, too_long, low_quality, shorts,
livestream, reaction_review (about style or format); not_channel, already_seen (hard hides); great_depth, right_level,
good_channel, more_like_this (likes). Notes are the person's own words and matter most.

no_match means the video does not fit what this topic is searching for at all. Treat it as the strongest signal:
work out what made it a mismatch (a different subject, a keyword with another meaning, the wrong kind of video) by
comparing its title and channel with the topic and the liked videos, put that in avoids in words that would catch
similar videos, and when a saved query is what let it in, suggest an add_exclusion (the word that pulled it in) or a
replace that narrows the query.

Return:
- wants: up to 5 short plain lines on what they want from this topic (level, kind of video, angle).
- avoids: up to 5 short plain lines on what they keep passing on.
  Update the current profile rather than starting over; drop lines the new feedback contradicts.
- refinedQuery: ONE YouTube search query (plain words; a leading minus excludes a word, e.g. -review) that should find
  videos they would like right now and that the saved queries are missing. Keep it under 80 characters.
- suggestions: 0 to 3 changes to the saved queries, only when the feedback clearly supports them.
  action "add" (queryId null, after = new query), "replace" (queryId, after = new text), "deactivate" (queryId,
  after null), "add_exclusion" (queryId, after = one word to exclude, without the minus).
  rationale: one sentence a person can check, citing the pattern in the feedback.

Base everything on the feedback given. Return only the JSON object described by the schema.`;

export const TUNER_OUTPUT_SCHEMA: Record<string, unknown> = JSON.parse(JSON.stringify(TuningResultSchema)) as Record<string, unknown>;

export function buildTunerUserPrompt(input: ITunerInput): string {
  return JSON.stringify({
    topic: input.topicName,
    queries: input.queries,
    currentProfile: input.currentProfile,
    feedback: input.feedback,
  });
}

/** Parses and tidies a tuner reply; throws if it doesn't match the schema. */
export function parseTunerReply(text: string, input: ITunerInput): TuningResult {
  const trimmed = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  const parsed = Value.Parse(TuningResultSchema, JSON.parse(fence?.[1] ?? trimmed));
  const ids = new Set(input.queries.map((q) => q.id));
  const clean = (lines: string[]): string[] => lines.map((l) => l.trim()).filter((l) => l.length > 0).slice(0, 5).map((l) => l.slice(0, 160));
  return {
    wants: clean(parsed.wants),
    avoids: clean(parsed.avoids),
    refinedQuery: parsed.refinedQuery.trim().slice(0, 100),
    suggestions: parsed.suggestions
      .filter((s) => (s.action === 'add' ? s.after !== null && s.after.trim() !== '' : s.queryId !== null && ids.has(s.queryId)))
      .filter((s) => s.action === 'deactivate' || (s.after !== null && s.after.trim() !== ''))
      .map((s) => ({ ...s, after: s.after?.trim().replace(/^-+/, '') ?? null, rationale: s.rationale.trim().slice(0, 300) }))
      .slice(0, 3),
  };
}
