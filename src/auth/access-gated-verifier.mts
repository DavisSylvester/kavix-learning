import type { IAccessChecker, IAuthUser, ITokenVerifier } from '../interfaces/index.mjs';

/** Verifies the token, then asks the access checker who the user is and whether they may still use the app. */
export class AccessGatedVerifier implements ITokenVerifier {

  public constructor(
    private readonly inner: ITokenVerifier,
    private readonly access: IAccessChecker,
  ) {}

  public async verify(token: string): Promise<IAuthUser | null> {
    const user = await this.inner.verify(token);
    return user ? this.access.resolve(user) : null;
  }
}
