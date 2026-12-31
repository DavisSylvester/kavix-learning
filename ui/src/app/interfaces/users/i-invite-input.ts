import type { InviteMethod } from './i-invite';

export interface IInviteInput {
  email: string;
  name: string | null;
  method: InviteMethod;
}
