import type { IAuthUser } from './i-auth-user.mjs';

/** Verifies a bearer token and returns the caller, or null if it is not valid. */
export interface ITokenVerifier {
  verify(token: string): Promise<IAuthUser | null>;
}
