import { GetSecretValueCommand, SecretsManagerClient } from '@aws-sdk/client-secrets-manager';

/**
 * Copies the keys of a JSON secret into `target` (normally `process.env`) without overwriting values
 * already set. Used at Lambda start-up, so secrets are not stored in the function's configuration.
 * Returns the number of keys copied; never logs values.
 */
export function mergeSecretJson(secretString: string, target: Record<string, string | undefined>): number {
  const parsed: unknown = JSON.parse(secretString);
  if (typeof parsed !== 'object' || parsed === null) return 0;
  let copied: number = 0;
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== 'string' || value === '') continue;
    if (target[key] !== undefined && target[key] !== '') continue;
    target[key] = value;
    copied++;
  }
  return copied;
}

/** Reads the app secret named by `secretId` from Secrets Manager into `target`. */
export async function loadAwsSecretInto(secretId: string, target: Record<string, string | undefined>): Promise<number> {
  const client: SecretsManagerClient = new SecretsManagerClient({});
  const res = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
  return res.SecretString ? mergeSecretJson(res.SecretString, target) : 0;
}
