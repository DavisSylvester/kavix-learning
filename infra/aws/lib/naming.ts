// Resource-name prefix: youtube-digest (2026-12-21), renamed by the owner to kavix-learning on 2026-12-22.
// Changing it REPLACES every deployed resource (rename = destroy and recreate).
export const PREFIX = 'kavix-learning';
export const ENV_NAME = 'prod';

// The repository name, used for the `application` tag (not the brand).
export const APPLICATION_TAG = 'kavix-learning';

export const AWS_ACCOUNT = '318205107378';
export const AWS_REGION = 'us-east-1';
export const AWS_PROFILE = 'dsylvesteriii';

export const resourceName = (friendlyName: string): string => `${PREFIX}-${friendlyName}-${ENV_NAME}`;
