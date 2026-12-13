import { isOAuthLoginAvailable } from './authConfig';

type EnvLike = Record<string, string | undefined>;

/**
 * An OAuth provider id as fa-auth-m8 publishes it (`ProviderId` in
 * auth-sdk-m8): lower-case, 2–32 characters. The set is open — the issuer
 * enables providers by configuration, so this UI never lists them itself.
 */
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9_-]{1,31}$/;

export function isProviderId(value: unknown): value is string {
  return typeof value === 'string' && PROVIDER_ID_PATTERN.test(value);
}

/**
 * Read the enabled provider ids from the issuer's `/meta`.
 *
 * Returns `null` when the issuer does not publish `oauth_providers`
 * (fa-auth-m8 before 2.5.0): the caller then falls back to Google, the only
 * provider those issuers offer. Malformed entries are dropped.
 */
export function oauthProvidersFromMeta(meta: unknown): string[] | null {
  if (!meta || typeof meta !== 'object') return null;
  const listed = (meta as { oauth_providers?: unknown }).oauth_providers;
  if (!Array.isArray(listed)) return null;
  return [...new Set(listed.filter(isProviderId))];
}

/**
 * The providers the sign-in page offers a button for.
 *
 * - No provider when the OAuth redirect target is not acceptable.
 * - `published` is the issuer's list; `null` (older issuer, or `/meta`
 *   unreachable) means Google alone, as before.
 * - `PUBLIC_AUTH_GOOGLE_ENABLED=false` still hides Google.
 */
export function resolveLoginProviders(
  published: string[] | null,
  locale: string,
  env: EnvLike = import.meta.env,
): string[] {
  if (!isOAuthLoginAvailable(locale, env)) return [];
  const providers = published ?? ['google'];
  if (env['PUBLIC_AUTH_GOOGLE_ENABLED'] === 'false') {
    return providers.filter((id) => id !== 'google');
  }
  return providers;
}

const DISPLAY_NAMES: Record<string, string> = {
  apple: 'Apple',
  github: 'GitHub',
  gitlab: 'GitLab',
  google: 'Google',
  microsoft: 'Microsoft',
};

/** A human label for a provider id; unknown ids are capitalized. */
export function providerDisplayName(id: string): string {
  return DISPLAY_NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1);
}

/** Fill a `"… {provider} …"` template with the provider's display name. */
export function continueWithLabel(template: string, id: string): string {
  return template.replace('{provider}', providerDisplayName(id));
}

/**
 * Whether a callback `error` value is one of the issuer's sign-in failure
 * codes (`google_signin_failed`, `oauth_signin_failed`, any
 * `<provider>_signin_failed`), shown as one neutral message.
 */
export function isSigninFailureCode(error: string): boolean {
  return /^[a-z][a-z0-9_-]{1,31}_signin_failed$/.test(error);
}
