import type { QuotaLedgerRepository } from '../repository/quota-ledger.repository.mjs';
import type { TopicsRepository } from '../repository/topics.repository.mjs';

/** Units one refine costs: one search page (100) plus the details call (1). */
export const REFINE_COST: number = 101;
/** Kept free on top of the daily runs' need (subscription run, manual searches). */
export const RESERVE_BUFFER: number = 1000;

export type QuotaStatus = { allowed: boolean; reason: string | null; used: number; refines: number; cap: number; reserve: number; dailyQuota: number };

/**
 * Decides whether an automatic refine may spend quota. It never lets refines eat into what the
 * daily topic runs need (active queries x 2 pages x 100 units) plus a buffer, and caps refines per day.
 */
export class QuotaGuard {

  public constructor(
    private readonly ledger: QuotaLedgerRepository,
    private readonly topics: TopicsRepository,
    private readonly dailyCap: number,
    private readonly dailyQuota: number,
  ) {}

  public async status(): Promise<QuotaStatus> {
    const today = await this.ledger.today();
    const topics = await this.topics.list(null);
    const activeQueries = topics.filter((t) => t.isActive).reduce((n, t) => n + t.queries.filter((q) => q.isActive).length, 0);
    const reserve = activeQueries * 200 + RESERVE_BUFFER;
    const base = { used: today.used, refines: today.refines, cap: this.dailyCap, reserve, dailyQuota: this.dailyQuota };
    if (today.refines >= this.dailyCap) return { ...base, allowed: false, reason: `daily refine cap reached (${this.dailyCap})` };
    if (today.used + REFINE_COST > this.dailyQuota - reserve) return { ...base, allowed: false, reason: 'quota held back for the daily runs' };
    return { ...base, allowed: true, reason: null };
  }
}
