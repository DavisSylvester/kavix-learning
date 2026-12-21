// Post-login Action: youtube-digest-allowlist (tenant auth-mgmt-it).
// Runs for the YouTube Digest apps only; every other app in the tenant is untouched.
// - Users of the invite-only DB connection `youtube-digest-users` are always allowed (sign-up is disabled there).
// - Social (Google) users must have a verified email listed in the ALLOWED_EMAILS secret (comma-separated).
// - Adds the user's email as a namespaced claim (Auth0 drops non-namespaced custom claims).
const CLIENT_IDS = ['FIr3lFshX2AfM3uaNDn1uk1JRuVdSkeo', 'gZ9YYmEUV7r0dIVc4NWJyFcytGky2s5O'];
const INVITE_ONLY_CONNECTION = 'youtube-digest-users';
const NAMESPACE = 'https://api.youtube-digest.local/';

exports.onExecutePostLogin = async (event, api) => {
  if (!CLIENT_IDS.includes(event.client.client_id)) return;

  const email = (event.user.email || '').toLowerCase();

  if (event.connection.name !== INVITE_ONLY_CONNECTION) {
    const allowed = (event.secrets.ALLOWED_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    if (!event.user.email_verified || !allowed.includes(email)) {
      api.access.deny('This account is not allowed to use YouTube Digest.');
      return;
    }
  }

  api.idToken.setCustomClaim(NAMESPACE + 'email', email);
  api.accessToken.setCustomClaim(NAMESPACE + 'email', email);
};
