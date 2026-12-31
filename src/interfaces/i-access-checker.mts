import type { IAuthUser } from './i-auth-user.mjs';

/** Decides, for each verified token, whether its user may use the app, and who they are inside it. */
export interface IAccessChecker {
  /** The user as the app should see them (owner aliases become the owner), or null when their access was revoked. */
  resolve(user: IAuthUser): Promise<IAuthUser | null>;
}
