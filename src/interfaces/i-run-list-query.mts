import type { RunStatus } from '../types/index.mjs';

/** Paging and filters for the run list. */
export interface IRunListQuery {
  /** Only this user's runs. */
  ownerId: string;
  page: number;
  pageSize: number;
  topicId: string | null;
  status: RunStatus | null;
}
