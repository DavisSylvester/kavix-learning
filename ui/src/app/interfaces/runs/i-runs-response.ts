import type { IRun } from './i-run';

export interface IRunsResponse {
  data: IRun[];
  count: number;
  page: number;
  pageSize: number;
}
