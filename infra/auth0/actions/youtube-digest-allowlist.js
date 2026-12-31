// Post-login Action: youtube-digest-allowlist (tenant auth-mgmt-it).
// Runs for the Kavix Learning apps only; every other app in the tenant is untouched.
// - Users of the invite-only DB connection `youtube-digest-users` are always allowed (sign-up is disabled there;
//   the admin creates them from the app's Manage > Users page, and a revoke blocks them in Auth0).
// - Social (Google) users must have a verified email that is either listed in the ALLOWED_EMAILS secret
//   (comma-separated: the admin's own addresses, so the admin is never locked out) or invited in the app.
//   The app answers POST ACCESS_CHECK_URL (`https://<app>/v1/access/check`) with { allowed } when the request
//   carries the ACCESS_CHECK_SECRET header. No answer = not allowed (unless listed in ALLOWED_EMAILS).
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

    const ok = event.user.email_verified && (allowed.includes(email) || (await isInvited(event, email)));
    if (!ok) {
      api.access.deny('This account is not invited to Kavix Learning. Ask the owner for an invite.');
      return;
    }
  }

  api.idToken.setCustomClaim(NAMESPACE + 'email', email);
  api.accessToken.setCustomClaim(NAMESPACE + 'email', email);
};

/** Asks the app whether the admin invited this email. Any failure counts as "no". */
async function isInvited(event, email) {
  const url = event.secrets.ACCESS_CHECK_URL;
  const secret = event.secrets.ACCESS_CHECK_SECRET;
  if (!url || !secret || !email) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-access-check-secret': secret },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const body = await res.json();
    return body && body.allowed === true;
  } catch (err) {
    console.log('Invite check failed', err && err.message);
    return false;
  }
}
