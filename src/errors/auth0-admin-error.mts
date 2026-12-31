/** An Auth0 Management API call failed. `status` is the HTTP status Auth0 answered (0 = no answer). */
export class Auth0AdminError extends Error {

  public constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'Auth0AdminError';
  }
}
