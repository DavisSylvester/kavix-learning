import type { RankerName, RankResult } from '../types/index.mjs';
import type { IRankInput, IRankingHints, IVideoRanker, ILocalAiRankerOptions } from '../interfaces/index.mjs';
import { RankerUnavailableError } from '../errors/index.mjs';
import { logger } from '../config/logger.mjs';
import { RANKING_OUTPUT_SCHEMA, RANKING_SYSTEM_PROMPT, buildRankingUserPrompt, parseRankingReply } from './prompt.mjs';

type ModelsReply = { data?: { id?: string }[] };
type ChatReply = { choices?: { message?: { content?: string | null } }[] };

/**
 * The local AI server (llama.cpp `llama-server`, or any OpenAI-compatible `/v1` server).
 * Throws RankerUnavailableError when the server can't be reached or can't serve the model,
 * so the caller can fall back. A reachable server that returns bad JSON throws a plain Error.
 */
export class LocalAiRanker implements IVideoRanker {

  public readonly name: RankerName = 'local';
  private resolvedModel: string | null = null;
  private readonly fetchFn: typeof fetch;

  public constructor(private readonly options: ILocalAiRankerOptions) {
    this.fetchFn = options.fetchFn ?? fetch;
  }

  public async isAvailable(): Promise<boolean> {
    try {
      await this.resolveModel(3000);
      return true;
    } catch (err: unknown) {
      logger.warn('Local AI server not available', { baseUrl: this.options.baseUrl, err: err instanceof Error ? err.message : String(err) });
      return false;
    }
  }

  public async rankBatch(inputs: IRankInput[], hints: IRankingHints): Promise<RankResult[]> {
    if (inputs.length === 0) return [];
    const model = await this.resolveModel(5000);
    const body = {
      model,
      temperature: 0.1,
      max_tokens: Math.min(8000, 400 + inputs.length * 350),
      messages: [
        { role: 'system', content: RANKING_SYSTEM_PROMPT },
        { role: 'user', content: buildRankingUserPrompt(inputs, hints) },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'ranking', strict: true, schema: RANKING_OUTPUT_SCHEMA } },
    };
    const res = await this.request('/v1/chat/completions', { method: 'POST', body: JSON.stringify(body) }, this.options.timeoutMs);
    const reply = (await res.json()) as ChatReply;
    const content = reply.choices?.[0]?.message?.content;
    if (!content) throw new Error('Local AI server returned an empty reply');
    return parseRankingReply(content, inputs);
  }

  private async resolveModel(timeoutMs: number): Promise<string> {
    if (this.options.model) return this.options.model;
    if (this.resolvedModel) return this.resolvedModel;
    const res = await this.request('/v1/models', { method: 'GET' }, timeoutMs);
    const models = (await res.json()) as ModelsReply;
    const id = models.data?.[0]?.id;
    if (!id) throw new RankerUnavailableError(this.name, 'server lists no models');
    this.resolvedModel = id;
    return id;
  }

  /** Network failures, timeouts, 404 (model/route missing) and 5xx all mean "unavailable". */
  private async request(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetchFn(`${this.options.baseUrl.replace(/\/$/, '')}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err: unknown) {
      throw new RankerUnavailableError(this.name, err instanceof Error ? err.message : String(err), err);
    }
    if (res.status === 404 || res.status >= 500) {
      throw new RankerUnavailableError(this.name, `HTTP ${res.status} from ${path}`);
    }
    if (!res.ok) {
      throw new Error(`Local AI server HTTP ${res.status} from ${path}: ${(await res.text()).slice(0, 300)}`);
    }
    return res;
  }
}
