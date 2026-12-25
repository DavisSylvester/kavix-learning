import type { IQuerySuggestion, IReasonInfo, ITuningPanel, Verdict } from '../interfaces';

/** The chips offered for one thumbs direction, in API order. */
export function chipsFor(reasons: IReasonInfo[], verdict: Verdict | null): IReasonInfo[] {
  return verdict ? reasons.filter((r) => r.verdict === verdict) : [];
}

/** One plain sentence for a suggested query change. */
export function describeSuggestion(s: IQuerySuggestion): string {
  switch (s.action) {
    case 'add': return `Add the query “${s.after ?? ''}”`;
    case 'replace': return `Change “${s.before ?? ''}” to “${s.after ?? ''}”`;
    case 'deactivate': return `Turn off the query “${s.before ?? ''}”`;
    case 'add_exclusion': return `Exclude “${s.after ?? ''}” from “${s.before ?? ''}” (→ “${s.before ?? ''} -${s.after ?? ''}”)`;
  }
}

/** The panel without one Better pick (after it was judged or dismissed). */
export function withoutPick(panel: ITuningPanel | null, videoId: string): ITuningPanel | null {
  return panel ? { ...panel, betterPicks: panel.betterPicks.filter((b) => b.videoId !== videoId) } : panel;
}
