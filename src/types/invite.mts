import { Type, type Static, type TNull, type TString, type TUnion } from '@sinclair/typebox';

const Nullable = <T extends TString>(schema: T): TUnion<[T, TNull]> => Type.Union([schema, Type.Null()]);

/** How an invited person signs in: with Google, or with an email and password the admin set up in Auth0. */
export const InviteMethodSchema = Type.Union([Type.Literal('google'), Type.Literal('password')]);
export type InviteMethod = Static<typeof InviteMethodSchema>;

export const InviteStatusSchema = Type.Union([Type.Literal('active'), Type.Literal('revoked')]);
export type InviteStatus = Static<typeof InviteStatusSchema>;

/** Someone the admin invited, as the Manage page shows them. */
export const InviteSchema = Type.Object({
  email: Type.String(),
  name: Nullable(Type.String()),
  method: InviteMethodSchema,
  status: InviteStatusSchema,
  invitedAt: Type.String(),
  /** Last time they used the app (null = has not signed in yet). */
  lastSeenAt: Nullable(Type.String()),
  revokedAt: Nullable(Type.String()),
});
export type Invite = Static<typeof InviteSchema>;

/** Someone who tried to sign in with Google but is not invited, as the Manage page shows them. */
export const AccessRequestSchema = Type.Object({
  email: Type.String(),
  attempts: Type.Integer({ minimum: 1 }),
  firstAt: Type.String(),
  lastAt: Type.String(),
});
export type AccessRequest = Static<typeof AccessRequestSchema>;
