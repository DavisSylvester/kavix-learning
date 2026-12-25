import Anthropic from '@anthropic-ai/sdk';
import type { TuningResult } from '../types/index.mjs';
import type { ITopicTuner, ITunerInput } from '../interfaces/index.mjs';
import { logger } from '../config/logger.mjs';
import { TUNER_OUTPUT_SCHEMA, TUNER_SYSTEM_PROMPT, buildTunerUserPrompt, parseTunerReply } from './tuner-prompt.mjs';

/**
 * Claude writes the taste profile, the refined query and query suggestions (owner's choice:
 * Claude for these few, high-value calls; scoring stays local-first).
 * Structured output, cached system prompt, server-side refusal fallback.
 */
export class ClaudeTopicTuner implements ITopicTuner {

  public constructor(
    private readonly client: Anthropic,
    private readonly model: string,
  ) {}

  public async tune(input: ITunerInput): Promise<TuningResult | null> {
    if (input.feedback.length === 0) return null;
    const response = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: TUNER_OUTPUT_SCHEMA },
      },
      system: [{ type: 'text', text: TUNER_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: buildTunerUserPrompt(input) }],
    });
    if (response.stop_reason === 'refusal') {
      logger.warn('Claude declined to tune a topic', { category: response.stop_details?.category ?? null });
      return null;
    }
    if (response.stop_reason === 'max_tokens') throw new Error('Tuner reply hit max_tokens');
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    return parseTunerReply(text, input);
  }
}
