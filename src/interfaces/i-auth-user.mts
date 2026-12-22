/** The signed-in caller, from a verified Auth0 access token. */
export interface IAuthUser {
  sub: string;
  email: string | null;
}
