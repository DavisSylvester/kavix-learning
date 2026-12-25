export type SuggestionAction = 'add' | 'replace' | 'deactivate' | 'add_exclusion';

/** A proposed change to a topic's saved queries. */
export interface IQuerySuggestion {
  id: string;
  topicId: string;
  action: SuggestionAction;
  queryId: string | null;
  before: string | null;
  after: string | null;
  rationale: string;
  evidenceVideoIds: string[];
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}
