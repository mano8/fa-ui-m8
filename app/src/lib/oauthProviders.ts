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
 * Why a sign-in did not complete, as the login page reports it. The callback
 * page never shows an error itself: it sends the browser back to the login
 * page with one of these codes.
 */
export const LOGIN_ERROR_CODES = ['signin_failed', 'exchange_failed', 'missing_code'] as const;
export type LoginErrorCode = (typeof LOGIN_ERROR_CODES)[number];

/**
 * The login-page fragment for a failed sign-in: `#auth_error=<code>`. Only a
 * code from `LOGIN_ERROR_CODES` travels, never the issuer's or a provider's
 * own text, and a fragment never reaches a server or its logs.
 */
export function loginErrorHash(code: LoginErrorCode): string {
  return `#auth_error=${code}`;
}

/**
 * The login error a URL fragment carries, or `null` when it carries none.
 * Any other `auth_error` value — the issuer's `<provider>_signin_failed`, a
 * provider's `access_denied`, anything typed by hand — reads as
 * `signin_failed`, so the page only ever shows a translated message.
 */
export function readLoginError(hash: string): LoginErrorCode | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get('auth_error');
  if (value === null) return null;
  return (LOGIN_ERROR_CODES as readonly string[]).includes(value)
    ? (value as LoginErrorCode)
    : 'signin_failed';
}
