/** Someone refused at Google sign-in because they are not invited. */
export interface IAccessRequest {
  email: string;
  attempts: number;
  firstAt: string;
  lastAt: string;
}
