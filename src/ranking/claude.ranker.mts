import Anthropic from '@anthropic-ai/sdk';
import type { RankerName, RankResult } from '../types/index.mjs';
import type { IRankInput, IRankingHints, IVideoRanker } from '../interfaces/index.mjs';
import { RankerUnavailableError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';
import { RANKING_OUTPUT_SCHEMA, RANKING_SYSTEM_PROMPT, buildRankingUserPrompt, parseRankingReply } from './prompt.mjs';

/**
 * Claude ranker (fallback when the local AI server is unreachable).
 * - Structured JSON output, checked again against the TypeBox schema.
 * - Low effort: classification doesn't need deep thinking (thinking can't be turned off on Opus 5.5).
 * - Stable system prompt cached; per-batch video list after it.
 * - Server-side refusal fallback opted in.
 * Credentials come from the environment (ANTHROPIC_API_KEY, or an `ant auth login` profile locally).
 */
export class ClaudeRanker implements IVideoRanker {

  public readonly name: RankerName = 'claude';

  public constructor(
    private readonly client: Anthropic,
    private readonly model: string,
  ) {}

  public async isAvailable(): Promise<boolean> {
    return true;
  }

  public async rankBatch(inputs: IRankInput[], hints: IRankingHints): Promise<RankResult[]> {
    if (inputs.length === 0) return [];
    let response: Anthropic.Beta.BetaMessage;
    try {
      response = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: {
          effort: 'low',
          format: { type: 'json_schema', schema: RANKING_OUTPUT_SCHEMA },
        },
        system: [{ type: 'text', text: RANKING_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: buildRankingUserPrompt(inputs, hints) }],
      });
    } catch (err: unknown) {
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new RankerUnavailableError(this.name, 'no valid Anthropic credentials', err);
      }
      if (err instanceof Anthropic.APIConnectionError) {
        throw new RankerUnavailableError(this.name, err.message, err);
      }
      throw err;
    }

    if (response.stop_reason === 'refusal') {
      logger.warn('Claude declined to rank a batch', { category: response.stop_details?.category ?? null });
      return [];
    }
    if (response.stop_reason === 'max_tokens') {
      throw new Error('Claude ranking reply hit max_tokens');
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('');
    return parseRankingReply(text, inputs);
  }
}
