import type { IReasonInfo, ITuningPanel, Verdict } from '../interfaces';

/** The chips offered for one thumbs direction, in API order. */
export function chipsFor(reasons: IReasonInfo[], verdict: Verdict | null): IReasonInfo[] {
  return verdict ? reasons.filter((r) => r.verdict === verdict) : [];
}

/** The panel without one Better pick (after it was judged or dismissed). */
export function withoutPick(panel: ITuningPanel | null, videoId: string): ITuningPanel | null {
  return panel ? { ...panel, betterPicks: panel.betterPicks.filter((b) => b.videoId !== videoId) } : panel;
}
