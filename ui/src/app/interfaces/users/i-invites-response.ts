import type { IInvite } from './i-invite';

export interface IInvitesResponse {
  data: IInvite[];
  /** False when the server has no Auth0 Management API client: only Google invites work. */
  passwordInvites: boolean;
}
