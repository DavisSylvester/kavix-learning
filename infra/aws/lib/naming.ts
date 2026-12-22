// Resource-name prefix, confirmed by the user on 2026-12-21.
// Changing it REPLACES every deployed resource (rename = destroy and recreate).
export const PREFIX = 'youtube-digest';
export const ENV_NAME = 'prod';

// The repository name, used for the `application` tag (not the brand).
export const APPLICATION_TAG = 'youtube-daily-digest';

export const AWS_ACCOUNT = '318205107378';
export const AWS_REGION = 'us-east-1';
export const AWS_PROFILE = 'dsylvesteriii';

export const resourceName = (friendlyName: string): string => `${PREFIX}-${friendlyName}-${ENV_NAME}`;
