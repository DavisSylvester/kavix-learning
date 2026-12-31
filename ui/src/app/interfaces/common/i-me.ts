export interface IMe {
  sub: string;
  email: string | null;
  /** True for the admin, who manages invites (Manage > Users). Older APIs leave it out. */
  isAdmin?: boolean;
}
