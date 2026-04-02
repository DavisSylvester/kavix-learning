import { google } from "googleapis";
import { env } from "../env.mjs";

export function createOAuth2Client(): InstanceType<typeof google.auth.OAuth2> {
  const oauth2Client = new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI,
  );

  oauth2Client.setCredentials({
    refresh_token: env.GOOGLE_REFRESH_TOKEN,
  });

  return oauth2Client;
}
